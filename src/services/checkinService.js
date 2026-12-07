import { DomainError } from "../domain/errors.js";
import { systemClock } from "../lib/clock.js";
import {
  assertTicketTokenSecret,
  signTicketToken,
  verifyTicketToken
} from "../lib/ticketToken.js";

export function createCheckinService(repository, { clock = systemClock } = {}) {
  if (
    typeof repository?.transitionPaidBookingToCheckedIn !== "function" ||
    typeof repository?.getBooking !== "function"
  ) {
    throw new TypeError("The check-in repository must support atomic booking check-in.");
  }
  assertTicketTokenSecret();

  return {
    createCode(booking) {
      if (!booking || booking.status !== "paid") {
        throw new DomainError("Only paid bookings have a check-in code.", "INVALID_STATE");
      }
      return signTicketToken(booking.reference);
    },

    async checkIn(code, expectedEventId) {
      if (
        expectedEventId !== undefined &&
        (typeof expectedEventId !== "string" || expectedEventId.trim().length === 0)
      ) {
        throw new DomainError("Event id is required.", "VALIDATION");
      }
      const { reference } = verifyTicketToken(code);
      const checkedInAt = clock.now().toISOString();
      const checkedIn = await repository.transitionPaidBookingToCheckedIn(
        reference,
        checkedInAt,
        expectedEventId
      );
      if (checkedIn) {
        return {
          reference: checkedIn.reference,
          status: checkedIn.status,
          checkedInAt: checkedIn.checkedInAt
        };
      }

      const booking = await repository.getBooking(reference);
      if (!booking) {
        throw new DomainError("Ticket code is invalid.", "INVALID");
      }
      if (booking.status === "checked_in") {
        throw new DomainError(
          `Ticket was already checked in at ${booking.checkedInAt}.`,
          "DUPLICATE_SCAN",
          { firstUsedAt: booking.checkedInAt }
        );
      }
      if (booking.status === "cancelled") {
        throw new DomainError("Cancelled bookings cannot be checked in.", "BOOKING_CANCELLED");
      }
      if (booking.status === "refunded") {
        throw new DomainError("Refunded bookings cannot be checked in.", "BOOKING_REFUNDED");
      }
      if (
        booking.status === "paid" &&
        expectedEventId !== undefined &&
        booking.eventId !== expectedEventId
      ) {
        throw new DomainError("Ticket belongs to a different event.", "EVENT_MISMATCH");
      }
      throw new DomainError("Only paid bookings can be checked in.", "INVALID_STATE");
    }
  };
}
