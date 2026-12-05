import { createConnection } from "../src/db/connection.js";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";

const database = createConnection();
const repository = createSQLiteRepository(database);
const eventId = "build-5-seed-event";
const tierId = "build-5-seed-general";

try {
  let event = await repository.getEvent(eventId);

  if (!event) {
    event = await repository.createEvent({
      id: eventId,
      organizerId: "build-5-seed-organizer",
      title: "Build 5 Seed Event",
      city: "Lagos",
      venue: "Civic Centre",
      date: "2027-03-20T17:00:00.000Z",
      published: false
    });
  }

  if (!(await repository.getTier(tierId))) {
    await repository.createTier({
      id: tierId,
      eventId,
      name: "General",
      priceCents: 5000,
      capacity: 100,
      sold: 0,
      available: 100
    });
  }

  if (!event.published) {
    await repository.updateEvent({ ...event, published: true });
  }

  console.log("Seed data is ready.");
} finally {
  database.close();
}
