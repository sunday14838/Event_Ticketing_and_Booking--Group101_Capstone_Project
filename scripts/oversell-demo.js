import { createConnection } from "../src/db/connection.js";
import { newId } from "../src/domain/ids.js";
import { charge } from "../src/lib/mockPaymentGateway.js";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";
import { createBookingService } from "../src/services/bookingService.js";

const database = createConnection();
const repository = createSQLiteRepository(database);
const bookingService = createBookingService(repository, { charge });
const eventId = newId();
const tierId = newId();
const capacity = 50;
const soldBeforeRequests = capacity - 1;

try {
  await repository.createEvent({
    id: eventId,
    organizerId: "oversell-demo-organizer",
    title: "Oversell demonstration",
    city: "Lagos",
    venue: "Test venue",
    date: "2027-03-20T17:00:00.000Z",
    published: true
  });
  await repository.createTier({
    id: tierId,
    eventId,
    name: "Last seat",
    priceCents: 100,
    capacity,
    sold: soldBeforeRequests,
    available: 1
  });

  const outcomes = await Promise.all(
    Array.from({ length: 50 }, (_, index) =>
      bookingService.createBooking(`oversell-attendee-${index}`, {
        eventId,
        tierId,
        quantity: 1
      }).then(
        (booking) => ({ success: true, booking }),
        (error) => ({ success: false, error })
      )
    )
  );
  const successful = outcomes.filter((outcome) => outcome.success);
  const seatsAccepted = successful.reduce(
    (total, outcome) => total + outcome.booking.quantity,
    0
  );
  const tierAfterRequests = await repository.getTier(tierId);

  console.log(`Booking requests succeeded: ${successful.length}`);
  console.log(
    `Seats sold including accepted requests: ${soldBeforeRequests + seatsAccepted} / ${capacity}`
  );
  console.log(
    `SQLite sold counter after the race: ${tierAfterRequests.sold} / ${capacity}`
  );
} finally {
  database.close();
}
