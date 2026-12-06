import { mockEvents } from "./mockData.js";

let events = structuredClone(mockEvents);
const bookings = new Map();

function clone(value) {
  return structuredClone(value);
}

function apiError(code, message) {
  throw { error: { code, message } };
}

function validateWholePrice(value) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  const number = typeof value === "string" ? Number(value) : value;
  if (!Number.isSafeInteger(number) || number < 0) {
    apiError("VALIDATION", "Maximum price must be a non-negative whole number.");
  }
  return number;
}

export async function listEvents(criteria = {}) {
  let result = events.filter((event) => event.published);

  if (criteria.q) {
    const query = String(criteria.q).trim().toLowerCase();
    if (query) {
      result = result.filter((event) =>
        event.title.toLowerCase().includes(query) ||
        event.venue.toLowerCase().includes(query));
    }
  }

  if (criteria.city) {
    const city = String(criteria.city).trim().toLowerCase();
    result = result.filter((event) => event.city.toLowerCase() === city);
  }

  const maxPriceCents = validateWholePrice(criteria.maxPriceCents);
  if (maxPriceCents !== undefined) {
    result = result.filter((event) =>
      event.tiers.length > 0 &&
      Math.min(...event.tiers.map((tier) => tier.priceCents)) <= maxPriceCents);
  }

  for (const key of ["from", "to"]) {
    if (criteria[key] !== undefined && criteria[key] !== "") {
      const dateString = String(criteria[key]);
      if (!Number.isFinite(Date.parse(dateString))) {
        apiError("VALIDATION", "Search dates must be valid ISO dates.");
      }
    }
  }
  if (criteria.from) {
    const fromTime = Date.parse(String(criteria.from));
    result = result.filter((event) => Date.parse(event.date) >= fromTime);
  }
  if (criteria.to) {
    const toValue = String(criteria.to);
    const toTime = toValue.length === 10
      ? Date.parse(`${toValue}T23:59:59.999Z`)
      : Date.parse(toValue);
    result = result.filter((event) => Date.parse(event.date) <= toTime);
  }
  if (criteria.onlyAvailable === true || criteria.onlyAvailable === "true") {
    result = result.filter((event) =>
      event.tiers.some((tier) => tier.available > 0));
  }

  const sortBy = criteria.sortBy ?? "date";
  if (!["date", "price", "availability"].includes(sortBy)) {
    apiError("VALIDATION", "Unknown sort option.");
  }

  result = [...result];
  result.sort((left, right) => {
    let difference = 0;
    if (sortBy === "date") {
      difference = Date.parse(left.date) - Date.parse(right.date);
    } else if (sortBy === "price") {
      const leftPrice = left.tiers.length ? Math.min(...left.tiers.map((tier) => tier.priceCents)) : Infinity;
      const rightPrice = right.tiers.length ? Math.min(...right.tiers.map((tier) => tier.priceCents)) : Infinity;
      difference = leftPrice - rightPrice;
    } else {
      const leftSeats = left.tiers.reduce((sum, tier) => sum + tier.available, 0);
      const rightSeats = right.tiers.reduce((sum, tier) => sum + tier.available, 0);
      difference = rightSeats - leftSeats;
    }
    if (difference !== 0) return difference;
    return left.title.localeCompare(right.title) || left.id.localeCompare(right.id);
  });

  return clone(result);
}

export async function getEvent(eventId) {
  const event = events.find((item) => item.id === eventId);
  if (!event || !event.published) {
    apiError("NOT_FOUND", "Event not found.");
  }
  return clone(event);
}

export async function createBooking(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    apiError("VALIDATION", "Booking details must be an object.");
  }

  const quantity = details.quantity;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
    apiError("VALIDATION", "Quantity must be a whole number from 1 to 10.");
  }

  const event = events.find((item) => item.id === details.eventId);
  const tier = event?.tiers.find((item) => item.id === details.tierId);
  if (!tier) {
    apiError("NOT_FOUND", "Ticket tier not found.");
  }
  if (!event.published) {
    apiError("INVALID_STATE", "Tickets can only be booked for published events.");
  }
  if (tier.available <= 0 || quantity > tier.available) {
    apiError("SOLD_OUT", "There are not enough tickets available.");
  }

  tier.available -= quantity;
  tier.sold += quantity;

  const reference = `TIX-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const booking = {
    id: `booking-${reference}`,
    reference,
    attendeeId: "attendee-1",
    eventId: event.id,
    tierId: tier.id,
    quantity,
    totalPriceCents: tier.priceCents * quantity,
    status: "pending"
  };
  bookings.set(reference, booking);
  return clone(booking);
}

export async function pay(reference, details = {}) {
  const booking = bookings.get(reference);
  if (!booking) {
    apiError("NOT_FOUND", "Booking not found.");
  }
  if (booking.status === "paid") {
    apiError("INVALID_TRANSITION", "This booking has already been paid.");
  }
  if (booking.status !== "pending") {
    apiError("INVALID_TRANSITION", "This booking cannot be paid.");
  }
  if (details.decline !== undefined && typeof details.decline !== "boolean") {
    apiError("VALIDATION", "decline must be a boolean.");
  }
  if (details.decline === true) {
    apiError("PAYMENT_DECLINED", "Payment was declined.");
  }

  const paidBooking = {
    ...booking,
    status: "paid",
    transactionId: `TXN-${Math.random().toString(36).slice(2, 10).toUpperCase()}`
  };
  bookings.set(reference, paidBooking);
  return clone(paidBooking);
}
