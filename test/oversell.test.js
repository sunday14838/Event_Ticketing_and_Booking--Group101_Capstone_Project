import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createConnection } from "../src/db/connection.js";
import { newId } from "../src/domain/ids.js";
import { charge } from "../src/lib/mockPaymentGateway.js";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";
import { createBookingService } from "../src/services/bookingService.js";

test("50 simultaneous booking attempts for the last seat allow exactly one booking", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ticketing-oversell-"));
  const database = createConnection(join(directory, "oversell.sqlite"));

  try {
    const repository = createSQLiteRepository(database);
    const bookingService = createBookingService(repository, { charge });
    const eventId = newId();
    const tierId = newId();
    const capacity = 50;

    await repository.createEvent({
      id: eventId,
      organizerId: "oversell-test-organizer",
      title: "Last seat test",
      city: "Lagos",
      venue: "Hall",
      date: "2027-03-20T17:00:00.000Z",
      published: true
    });
    await repository.createTier({
      id: tierId,
      eventId,
      name: "General",
      priceCents: 500,
      capacity,
      sold: capacity - 1,
      available: 1
    });

    const outcomes = await Promise.all(
      Array.from({ length: 50 }, (_, index) =>
        bookingService.createBooking(`oversell-test-attendee-${index}`, {
          eventId,
          tierId,
          quantity: 1
        }).then(
          (booking) => ({ success: true, booking }),
          (error) => ({ success: false, error })
        )
      )
    );
    const succeeded = outcomes.filter((outcome) => outcome.success);
    const soldOut = outcomes.filter(
      (outcome) => !outcome.success && outcome.error.code === "SOLD_OUT"
    );
    const otherFailures = outcomes.filter(
      (outcome) => !outcome.success && outcome.error.code !== "SOLD_OUT"
    );

    assert.equal(succeeded.length, 1);
    assert.equal(soldOut.length, 49);
    assert.equal(otherFailures.length, 0);
    assert.equal((await repository.getTier(tierId)).sold, capacity);
  } finally {
    database.close();
    await rm(directory, { recursive: true, force: true });
  }
});
