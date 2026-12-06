import { DomainError } from "../domain/errors.js";
import { newId, newReference } from "../domain/ids.js";
import { systemClock } from "../lib/clock.js";

const MAX_QUANTITY = 10;

function requireQuantity(quantity) {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    throw new DomainError("Quantity must be a whole number from 1 to 10.", "VALIDATION");
  }
}

export function createWaitlistService(repository, seatService, {
  clock = systemClock
} = {}) {
  return {
    async join(attendeeId, details) {
      if (!details || typeof details !== "object" || Array.isArray(details)) {
        throw new DomainError("Waitlist details must be an object.", "VALIDATION");
      }
      const { eventId, tierId, quantity = 1 } = details;
      requireQuantity(quantity);

      const tier = await repository.getTier(tierId);
      if (!tier || tier.eventId !== eventId) {
        throw new DomainError("Ticket tier not found.", "NOT_FOUND");
      }
      const event = await repository.getEvent(eventId);
      if (!event || !event.published) {
        throw new DomainError("Waitlists are only available for published events.", "NOT_FOUND");
      }
      if (await repository.getActiveWaitlistEntry(tierId, attendeeId)) {
        throw new DomainError("You are already on this tier's waitlist.", "ALREADY_ON_WAITLIST");
      }
      if (tier.available > 0) {
        throw new DomainError("Tickets are still available for this tier.", "NOT_SOLD_OUT");
      }

      const entry = {
        id: newId(),
        eventId,
        tierId,
        attendeeId,
        quantity,
        status: "waiting",
        joinedAt: clock.now().toISOString()
      };

      return repository.createWaitlistEntry(entry);
    },

    async listOffers(attendeeId) {
      return repository.listWaitlistOffersForAttendee(attendeeId);
    },

    async accept(attendeeId, entryId) {
      const entry = await repository.getWaitlistEntry(entryId);
      if (!entry || entry.attendeeId !== attendeeId) {
        throw new DomainError("Waitlist offer not found.", "NOT_FOUND");
      }
      if (entry.status !== "offered") {
        throw new DomainError("This waitlist offer is no longer available.", "OFFER_EXPIRED");
      }
      if (Date.parse(entry.offerExpiresAt) <= clock.now().getTime()) {
        await seatService.expireOffer(entry.id);
        throw new DomainError("This waitlist offer has expired.", "OFFER_EXPIRED");
      }

      const accepted = await repository.transitionWaitlistEntry(entry.id, "offered", {
        status: "accepted"
      });
      if (!accepted) {
        throw new DomainError("This waitlist offer is no longer available.", "OFFER_EXPIRED");
      }

      let reference;
      do {
        reference = newReference();
      } while (await repository.getBooking(reference));

      try {
        const booking = await repository.createBooking({
          id: newId(),
          reference,
          attendeeId,
          eventId: entry.eventId,
          tierId: entry.tierId,
          quantity: entry.quantity,
          totalPriceCents: (await repository.getTier(entry.tierId)).priceCents * entry.quantity,
          status: "pending",
          createdAt: clock.now().toISOString()
        });
        await repository.transitionWaitlistEntry(entry.id, "accepted", {
          bookingReference: booking.reference
        });
        return booking;
      } catch (error) {
        await repository.transitionWaitlistEntry(entry.id, "accepted", {
          status: "offered"
        });
        throw error;
      }
    }
  };
}
