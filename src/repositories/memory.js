import { DomainError } from "../domain/errors.js";

export function createMemoryRepository() {
  const events = new Map();
  const tiers = new Map();
  const bookings = new Map();
  const users = new Map();
  const waitlistEntries = new Map();

  return {
    async createUser(user) {
      if (Array.from(users.values()).some((saved) => saved.email === user.email)) {
        throw new DomainError("An account with this email already exists.", "EMAIL_TAKEN");
      }
      users.set(user.id, user);
      return user;
    },

    async getUserByEmail(email) {
      return Array.from(users.values()).find((user) => user.email === email) ?? null;
    },

    async getUserById(userId) {
      return users.get(userId) ?? null;
    },

    async createEvent(event) {
      events.set(event.id, event);
      return event;
    },

    async getEvent(eventId) {
      return events.get(eventId) ?? null;
    },

    async updateEvent(event) {
      if (!events.has(event.id)) {
        return null;
      }

      events.set(event.id, event);
      return event;
    },

    async listEvents() {
      return Array.from(events.values());
    },

    async createTier(tier) {
      tiers.set(tier.id, tier);
      return tier;
    },

    async getTier(tierId) {
      return tiers.get(tierId) ?? null;
    },

    async reserveSeats(tierId, quantity) {
      const tier = tiers.get(tierId);

      if (!tier || tier.sold + quantity > tier.capacity) {
        throw new DomainError("There are not enough tickets available.", "SOLD_OUT");
      }

      const updatedTier = {
        ...tier,
        sold: tier.sold + quantity,
        available: tier.available - quantity
      };
      tiers.set(tierId, updatedTier);
      return updatedTier;
    },

    async releaseSeats(tierId, quantity) {
      const tier = tiers.get(tierId);
      if (!tier || quantity < 1 || tier.sold < quantity) {
        throw new DomainError("There are not enough reserved seats to release.", "INVALID_STATE");
      }

      const updatedTier = {
        ...tier,
        sold: tier.sold - quantity,
        available: tier.available + quantity
      };
      tiers.set(tierId, updatedTier);
      return updatedTier;
    },

    async updateTier(tier) {
      if (!tiers.has(tier.id)) {
        return null;
      }

      tiers.set(tier.id, tier);
      return tier;
    },

    async listTiersForEvent(eventId) {
      return Array.from(tiers.values()).filter((tier) => tier.eventId === eventId);
    },

    async createBooking(booking) {
      const reference = booking.reference.toUpperCase();
      const saved = { createdAt: new Date().toISOString(), ...booking };
      bookings.set(reference, saved);
      return saved;
    },

    async getBooking(reference) {
      return bookings.get(reference.toUpperCase()) ?? null;
    },

    async listBookingsForAttendee(attendeeId) {
      return Array.from(bookings.values())
        .filter((booking) => booking.attendeeId === attendeeId);
    },

    async updateBooking(booking) {
      const reference = booking.reference.toUpperCase();

      if (!bookings.has(reference)) {
        return null;
      }

      bookings.set(reference, booking);
      return booking;
    },

    async transitionBooking(reference, expectedStatus, changes) {
      const normalizedReference = reference.toUpperCase();
      const booking = bookings.get(normalizedReference);
      if (!booking || booking.status !== expectedStatus) {
        return null;
      }

      const updated = { ...booking, ...changes };
      bookings.set(normalizedReference, updated);
      return updated;
    },

    async transitionPaidBookingToCheckedIn(reference, checkedInAt, expectedEventId) {
      const normalizedReference = reference.toUpperCase();
      const booking = bookings.get(normalizedReference);
      if (
        !booking ||
        booking.status !== "paid" ||
        (expectedEventId !== undefined && booking.eventId !== expectedEventId)
      ) {
        return null;
      }

      const updated = { ...booking, status: "checked_in", checkedInAt };
      bookings.set(normalizedReference, updated);
      return updated;
    },

    async listExpiredPendingBookings(cutoff) {
      const cutoffTime = Date.parse(cutoff);
      return Array.from(bookings.values()).filter((booking) =>
        booking.status === "pending" && Date.parse(booking.createdAt) < cutoffTime);
    },

    async listBookings() {
      return Array.from(bookings.values());
    },

    async createWaitlistEntry(entry) {
      const duplicate = Array.from(waitlistEntries.values()).some((saved) =>
        saved.tierId === entry.tierId &&
        saved.attendeeId === entry.attendeeId &&
        ["waiting", "offered"].includes(saved.status));
      if (duplicate) {
        throw new DomainError("You are already on this tier's waitlist.", "ALREADY_ON_WAITLIST");
      }
      waitlistEntries.set(entry.id, entry);
      return entry;
    },

    async getWaitlistEntry(entryId) {
      return waitlistEntries.get(entryId) ?? null;
    },

    async getActiveWaitlistEntry(tierId, attendeeId) {
      return Array.from(waitlistEntries.values()).find((entry) =>
        entry.tierId === tierId &&
        entry.attendeeId === attendeeId &&
        ["waiting", "offered"].includes(entry.status)) ?? null;
    },

    async listWaitingWaitlistEntries(tierId) {
      return Array.from(waitlistEntries.values())
        .filter((entry) => entry.tierId === tierId && entry.status === "waiting")
        .sort((left, right) => Date.parse(left.joinedAt) - Date.parse(right.joinedAt));
    },

    async transitionWaitlistEntry(entryId, expectedStatus, changes) {
      const entry = waitlistEntries.get(entryId);
      if (!entry || entry.status !== expectedStatus) {
        return null;
      }
      const updated = { ...entry, ...changes };
      waitlistEntries.set(entryId, updated);
      return updated;
    },

    async listWaitlistOffersForAttendee(attendeeId) {
      return Array.from(waitlistEntries.values())
        .filter((entry) => entry.attendeeId === attendeeId && entry.status === "offered");
    },

    async listExpiredWaitlistOffers(cutoff) {
      const cutoffTime = Date.parse(cutoff);
      return Array.from(waitlistEntries.values()).filter((entry) =>
        entry.status === "offered" && Date.parse(entry.offerExpiresAt) <= cutoffTime);
    }
  };
}
