import { DomainError } from "../domain/errors.js";
import { assertTransition } from "../domain/bookingStateMachine.js";
import { newId, newReference } from "../domain/ids.js";

function requireUserId(userId) {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw new DomainError("An authenticated user is required.", "UNAUTHENTICATED");
  }

  return userId.trim();
}

function requireReference(reference) {
  if (typeof reference !== "string" || reference.trim().length === 0) {
    throw new DomainError("Booking reference is required.", "VALIDATION");
  }

  return reference.trim().toUpperCase();
}

function requireObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new DomainError(`${label} must be an object.`, "VALIDATION");
  }
}

function assertBookingOwner(booking, userId) {
  if (booking.attendeeId !== userId) {
    throw new DomainError("Booking not found.", "NOT_FOUND");
  }
}

export function createBookingService(repository, paymentGateway) {
  if (!paymentGateway || typeof paymentGateway.charge !== "function") {
    throw new TypeError("A payment gateway with an async charge method is required.");
  }

  return {
    async createBooking(userId, details) {
      const attendeeId = requireUserId(userId);
      requireObject(details, "Booking details");

      const { eventId, tierId, quantity } = details;

      if (typeof tierId !== "string" || tierId.trim().length === 0) {
        throw new DomainError("Ticket tier id is required.", "VALIDATION");
      }

      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new DomainError("Quantity must be a whole number from 1 to 10.", "VALIDATION");
      }

      const tier = await repository.getTier(tierId);

      if (!tier || (eventId !== undefined && tier.eventId !== eventId)) {
        throw new DomainError("Ticket tier not found.", "NOT_FOUND");
      }

      const event = await repository.getEvent(tier.eventId);

      if (!event) {
        throw new DomainError("Event not found.", "NOT_FOUND");
      }

      if (!event.published) {
        throw new DomainError("Tickets can only be booked for published events.", "INVALID_STATE");
      }

      const totalPriceCents = tier.priceCents * quantity;

      if (!Number.isSafeInteger(totalPriceCents)) {
        throw new DomainError("Booking total exceeds the supported amount.", "VALIDATION");
      }

      let reference;

      do {
        reference = newReference();
      } while (await repository.getBooking(reference));

      await repository.reserveSeats(tier.id, quantity);

      const booking = {
        id: newId(),
        reference,
        attendeeId,
        eventId: event.id,
        tierId: tier.id,
        quantity,
        totalPriceCents,
        status: "pending"
      };

      await repository.createBooking(booking);

      return booking;
    },

    async listBookings(userId) {
      const attendeeId = requireUserId(userId);
      return repository.listBookingsForAttendee(attendeeId);
    },

    async getBooking(userId, reference) {
      const attendeeId = requireUserId(userId);
      const booking = await repository.getBooking(requireReference(reference));
      if (!booking || booking.attendeeId !== attendeeId) {
        throw new DomainError("Booking not found.", "NOT_FOUND");
      }
      return booking;
    },

    async payBooking(userId, reference, details = {}) {
      const attendeeId = requireUserId(userId);
      requireObject(details, "Payment details");
      const bookingReference = requireReference(reference);

      if (details.decline !== undefined && typeof details.decline !== "boolean") {
        throw new DomainError("decline must be a boolean.", "VALIDATION");
      }

      const booking = await repository.getBooking(bookingReference);

      if (!booking) {
        throw new DomainError("Booking not found.", "NOT_FOUND");
      }

      assertBookingOwner(booking, attendeeId);
      assertTransition(booking.status, "paid");

      const result = await paymentGateway.charge({
        amountCents: booking.totalPriceCents,
        reference: booking.reference,
        decline: details.decline === true
      });

      if (result?.success !== true) {
        throw new DomainError("Payment was declined.", "PAYMENT_DECLINED");
      }

      return repository.updateBooking({
        ...booking,
        status: "paid",
        transactionId: result.transactionId
      });
    },

    async cancelBooking(userId, reference) {
      const attendeeId = requireUserId(userId);
      const booking = await repository.getBooking(requireReference(reference));

      if (!booking) {
        throw new DomainError("Booking not found.", "NOT_FOUND");
      }

      assertBookingOwner(booking, attendeeId);

      if (booking.status !== "pending") {
        throw new DomainError(
          "Only pending bookings can be cancelled.",
          "INVALID_TRANSITION"
        );
      }

      assertTransition(booking.status, "cancelled");

      const tier = await repository.getTier(booking.tierId);

      if (!tier) {
        throw new DomainError("Ticket tier not found.", "NOT_FOUND");
      }

      await repository.updateTier({
        ...tier,
        available: tier.available + booking.quantity,
        sold: tier.sold - booking.quantity
      });

      return repository.updateBooking({ ...booking, status: "cancelled" });
    }
  };
}
