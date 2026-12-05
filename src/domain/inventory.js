
import { DomainError } from "./errors.js";
import { newId, newReference } from "./ids.js";
import { WaitlistQueue } from "./waitlistQueue.js";

export function createStore() {
  return {
    events: new Map(),
    bookings: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map()
  };
}


function isValidIsoDate(value) {
  if (typeof value !== "string") {
    return false;
  }

  const match = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.exec(value);

  if (!match || !Number.isFinite(Date.parse(value))) {
    return false;
  }

  const [year, month, day] = match[1].split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}


export function createEvent(store, details) {
  if (!store || !(store.events instanceof Map)) {
    throw new DomainError(
      "A valid inventory store is required.",
      "VALIDATION"
    );
  }

  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("Event details are required.", "VALIDATION");
  }

  const { name, title, city, venue, date } = details;
  const eventTitle = title ?? name;
  const hasBuildTwoDetails = title !== undefined;

  if (typeof eventTitle !== "string" || eventTitle.trim().length === 0) {
    throw new DomainError(
      "Event title is required.",
      "VALIDATION"
    );
  }

  if (
    hasBuildTwoDetails &&
    (
      typeof city !== "string" ||
      city.trim().length === 0 ||
      typeof venue !== "string" ||
      venue.trim().length === 0 ||
      !isValidIsoDate(date)
    )
  ) {
    throw new DomainError(
      "A valid city, venue, and ISO date are required.",
      "VALIDATION"
    );
  }

  const event = {
    id: newId(),
    name: eventTitle.trim(),
    title: eventTitle.trim(),
    city: typeof city === "string" ? city.trim() : undefined,
    venue: typeof venue === "string" ? venue.trim() : undefined,
    date,
    published: false,
    tiers: new Map()
  };

  store.events.set(event.id, event);

  return event;
}

export function publishEvent(store, eventId) {
  if (!store || !(store.events instanceof Map)) {
    throw new DomainError(
      "A valid inventory store is required.",
      "VALIDATION"
    );
  }

  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError("Event not found.", "NOT_FOUND");
  }

  if (!(event.tiers instanceof Map) || event.tiers.size === 0) {
    throw new DomainError(
      "An event must have at least one ticket tier before publishing.",
      "INVALID_STATE"
    );
  }

  event.published = true;

  return event;
}

export function unpublishEvent(store, eventId) {
  if (!store || !(store.events instanceof Map)) {
    throw new DomainError(
      "A valid inventory store is required.",
      "VALIDATION"
    );
  }

  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError("Event not found.", "NOT_FOUND");
  }

  event.published = false;

  return event;
}

export function listEventSummaries(store, options = {}) {
  if (!store || !(store.events instanceof Map)) {
    throw new DomainError(
      "A valid inventory store is required.",
      "VALIDATION"
    );
  }

  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new DomainError("Event list options must be an object.", "VALIDATION");
  }

  const { publishedOnly = true } = options;

  if (typeof publishedOnly !== "boolean") {
    throw new DomainError(
      "publishedOnly must be a boolean.",
      "VALIDATION"
    );
  }

  const summaries = [];

  for (const event of store.events.values()) {
    if (publishedOnly && !event.published) {
      continue;
    }

    summaries.push({
      id: event.id,
      title: event.title ?? event.name,
      city: event.city,
      venue: event.venue,
      date: event.date,
      published: event.published === true,
      tiers: Array.from(event.tiers.values(), (tier) => ({
        id: tier.id,
        name: tier.name,
        priceCents: tier.priceCents ?? tier.priceKobo,
        available: tier.available
      }))
    });
  }

  return summaries;
}

export function addTier(store, eventId, tierDetails) {
  if (!store || !(store.events instanceof Map)) {
    throw new DomainError(
      "A valid inventory store is required.",
      "VALIDATION"
    );
  }

  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError(
      "Event not found.",
      "NOT_FOUND"
    );
  }

  if (!tierDetails || typeof tierDetails !== "object") {
    throw new DomainError("Ticket tier details are required.", "VALIDATION");
  }

  const { name, capacity } = tierDetails;
  const price = tierDetails.priceCents ?? tierDetails.priceKobo;

  if (typeof name !== "string" || name.trim().length === 0) {
    throw new DomainError(
      "Ticket tier name is required.",
      "VALIDATION"
    );
  }

  if (!Number.isSafeInteger(capacity) || capacity <= 0) {
    throw new DomainError(
      "Capacity must be a positive whole number.",
      "VALIDATION"
    );
  }

  if (!Number.isSafeInteger(price) || price < 0) {
    throw new DomainError(
      "Ticket price must be a non-negative whole number of cents.",
      "VALIDATION"
    );
  }

  const tier = {
    id: newId(),
    eventId,
    name: name.trim(),
    capacity,
    available: capacity,
    sold: 0,
    priceCents: price,
    priceKobo: price
  };

  event.tiers.set(tier.id, tier);

  store.waitlists.set(tier.id, new WaitlistQueue());

  return tier;
}


export function bookTickets(store, eventId, tierId, bookingDetails) {
  if (
    !store ||
    !(store.events instanceof Map) ||
    !(store.bookings instanceof Map) ||
    !(store.bookingsByReference instanceof Map)
  ) {
    throw new DomainError(
      "A valid inventory store is required.",
      "VALIDATION"
    );
  }

  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError(
      "Event not found.",
      "NOT_FOUND"
    );
  }

  const tier = event.tiers.get(tierId);

  if (!tier) {
    throw new DomainError(
      "Ticket tier not found.",
      "NOT_FOUND"
    );
  }

  if (!bookingDetails || typeof bookingDetails !== "object") {
    throw new DomainError(
      "Booking details are required.",
      "VALIDATION"
    );
  }

  const { attendeeName, quantity } = bookingDetails;

  if (
    typeof attendeeName !== "string" ||
    attendeeName.trim().length === 0
  ) {
    throw new DomainError(
      "Attendee name is required.",
      "VALIDATION"
    );
  }

  if (
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > 10
  ) {
    throw new DomainError(
      "You can book between 1 and 10 tickets.",
      "VALIDATION"
    );
  }

  if (tier.available < quantity) {
    throw new DomainError(
      "There are not enough tickets available.",
      "SOLD_OUT"
    );
  }

  const totalPriceKobo = tier.priceKobo * quantity;

  if (!Number.isSafeInteger(totalPriceKobo)) {
    throw new DomainError(
      "Booking total exceeds the supported amount.",
      "VALIDATION"
    );
  }

  let reference;

  do {
    reference = newReference();
  } while (store.bookingsByReference.has(reference));

  const booking = {
    id: newId(),
    reference,
    eventId,
    tierId,
    attendeeName: attendeeName.trim(),
    quantity,
    totalPriceCents: totalPriceKobo,
    totalPriceKobo,
    status: "CONFIRMED"
  };

  // Update inventory only after all validation succeeds.
  tier.available -= quantity;
  tier.sold += quantity;

  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(reference, booking);

  return booking;
}


export function cancelBooking(store, bookingId) {
  if (
    !store ||
    !(store.bookings instanceof Map) ||
    !(store.events instanceof Map)
  ) {
    throw new DomainError(
      "A valid inventory store is required.",
      "VALIDATION"
    );
  }

  const booking = store.bookings.get(bookingId);

  if (!booking) {
    throw new DomainError(
      "Booking not found.",
      "NOT_FOUND"
    );
  }

  if (booking.status === "CANCELLED") {
    throw new DomainError(
      "This booking has already been cancelled.",
      "VALIDATION"
    );
  }

  const event = store.events.get(booking.eventId);
  const tier = event?.tiers.get(booking.tierId);

  if (!tier) {
    throw new DomainError(
      "The ticket tier associated with this booking was not found.",
      "NOT_FOUND"
    );
  }

  // Restore the tickets before marking the booking as cancelled.
  tier.available += booking.quantity;
  tier.sold -= booking.quantity;
  booking.status = "CANCELLED";

  return booking;
}


export function findBookingByReference(store, reference) {
  if (!store || !(store.bookingsByReference instanceof Map)) {
    throw new DomainError(
      "A valid inventory store is required.",
      "VALIDATION"
    );
  }

  if (typeof reference !== "string" || reference.trim().length === 0) {
    throw new DomainError(
      "A valid booking reference is required.",
      "VALIDATION"
    );
  }

  const booking = store.bookingsByReference.get(
    reference.trim().toUpperCase()
  );

  if (!booking) {
    throw new DomainError(
      "Booking not found.",
      "NOT_FOUND"
    );
  }

  return booking;
}


export function joinWaitlist(store, eventId, tierId, waitlistDetails) {
  if (
    !store ||
    !(store.events instanceof Map) ||
    !(store.waitlists instanceof Map)
  ) {
    throw new DomainError(
      "A valid inventory store is required.",
      "VALIDATION"
    );
  }

  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError(
      "Event not found.",
      "NOT_FOUND"
    );
  }

  const tier = event.tiers.get(tierId);

  if (!tier) {
    throw new DomainError(
      "Ticket tier not found.",
      "NOT_FOUND"
    );
  }

  if (!waitlistDetails || typeof waitlistDetails !== "object") {
    throw new DomainError(
      "Waitlist details are required.",
      "VALIDATION"
    );
  }

  const { attendeeName, quantity } = waitlistDetails;

  if (
    typeof attendeeName !== "string" ||
    attendeeName.trim().length === 0
  ) {
    throw new DomainError(
      "Attendee name is required.",
      "VALIDATION"
    );
  }

  if (
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > 10
  ) {
    throw new DomainError(
      "You can request between 1 and 10 tickets.",
      "VALIDATION"
    );
  }

  if (tier.available >= quantity) {
    throw new DomainError(
      "Tickets are currently available. Please make a booking.",
      "VALIDATION"
    );
  }

  const queue = store.waitlists.get(tierId);

  if (!queue) {
    throw new DomainError(
      "Waitlist not found for this ticket tier.",
      "NOT_FOUND"
    );
  }

  const entry = {
    id: newId(),
    eventId,
    tierId,
    attendeeName: attendeeName.trim(),
    quantity,
    joinedAt: new Date().toISOString()
  };

  queue.enqueue(entry);

  return entry;
}
