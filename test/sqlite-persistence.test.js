import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createConnection } from "../src/db/connection.js";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";

test("SQLite repository persists events, tiers, and bookings across connections", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ticketing-sqlite-"));
  const filename = join(directory, "test.sqlite");
  let database;

  try {
    database = createConnection(filename);
    let repository = createSQLiteRepository(database);

    let event = await repository.createEvent({
      id: "event-1",
      organizerId: "organizer-1",
      title: "Persistent event",
      city: "Lagos",
      venue: "Hall",
      date: "2027-03-20T17:00:00.000Z",
      published: false
    });
    let tier = await repository.createTier({
      id: "tier-1",
      eventId: event.id,
      name: "General",
      priceCents: 500,
      capacity: 4,
      sold: 1,
      available: 3
    });
    let booking = await repository.createBooking({
      id: "booking-1",
      reference: "ABCD2345",
      attendeeId: "attendee-1",
      eventId: event.id,
      tierId: tier.id,
      quantity: 1,
      totalPriceCents: 500,
      status: "pending"
    });
    event = await repository.updateEvent({ ...event, published: true });
    tier = await repository.updateTier({
      ...tier,
      sold: 2,
      available: 2
    });
    booking = await repository.updateBooking({
      ...booking,
      status: "paid",
      transactionId: "transaction-1"
    });

    database.close();
    database = null;
    database = createConnection(filename);
    repository = createSQLiteRepository(database);

    assert.deepEqual(await repository.getEvent(event.id), event);
    assert.deepEqual(await repository.listEvents(), [event]);
    assert.deepEqual(await repository.getTier(tier.id), {
      ...tier,
      available: 2
    });
    assert.deepEqual(await repository.listTiersForEvent(event.id), [tier]);
    assert.deepEqual(await repository.getBooking("abcd2345"), booking);
  } finally {
    database?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("SQLite schema enforces foreign keys and the sold capacity check", async () => {
  const database = createConnection(":memory:");

  try {
    const repository = createSQLiteRepository(database);
    const event = await repository.createEvent({
      id: "event-2",
      organizerId: "organizer-2",
      title: "Constraint event",
      city: "Abuja",
      venue: "Hall",
      date: "2027-03-20",
      published: false
    });

    assert.throws(() => {
      database.prepare(
        "INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold) VALUES (?, ?, ?, ?, ?, ?)"
      ).run("bad-tier", event.id, "Invalid", 100, 1, 2);
    }, /CHECK constraint failed/);

    assert.throws(() => {
      database.prepare(
        "INSERT INTO events (id, organizer_id, title, city, venue, date, published) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run("orphan-event", "missing-user", "Orphan", "Lagos", "Hall", "2027-03-20", 0);
    }, /FOREIGN KEY constraint failed/);
  } finally {
    database.close();
  }
});
