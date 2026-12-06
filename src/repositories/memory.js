import { DomainError } from "../domain/errors.js";

export function createMemoryRepository() {
  const events = new Map();
  const tiers = new Map();
  const bookings = new Map();
  const users = new Map();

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
      bookings.set(reference, booking);
      return booking;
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
    }
  };
}
