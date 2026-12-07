import test from "node:test";
import assert from "node:assert/strict";

import { createConnection } from "../src/db/connection.js";
import { newId, newReference } from "../src/domain/ids.js";
import { createHttpServer } from "../src/http/app.js";
import { createRateLimiter } from "../src/lib/rateLimit.js";
import { signToken } from "../src/lib/token.js";
import {
  assertTicketTokenSecret,
  signTicketToken,
  verifyTicketToken
} from "../src/lib/ticketToken.js";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";
import { createCheckinService } from "../src/services/checkinService.js";

process.env.JWT_SECRET = "checkin-test-login-secret";
process.env.TICKET_TOKEN_SECRET = "checkin-test-ticket-secret";

async function createPaidBooking() {
  const database = createConnection(":memory:");
  const repository = createSQLiteRepository(database);
  const eventId = newId();
  const tierId = newId();
  const reference = newReference();
  await repository.createEvent({
    id: eventId,
    organizerId: newId(),
    title: "Check-in test",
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
    capacity: 1,
    sold: 1,
    available: 0
  });
  const booking = await repository.createBooking({
    id: newId(),
    reference,
    attendeeId: newId(),
    eventId,
    tierId,
    quantity: 1,
    totalPriceCents: 500,
    status: "paid"
  });
  return {
    database,
    repository,
    booking,
    service: createCheckinService(repository)
  };
}

test("ticket tokens sign only the booking reference and issued-at time", () => {
  const token = signTicketToken("ABCD2345", {
    issuedAt: 123,
    secret: process.env.TICKET_TOKEN_SECRET
  });
  const payload = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString());

  assert.deepEqual(payload, { reference: "ABCD2345", iat: 123 });
  assert.deepEqual(verifyTicketToken(token), { reference: "ABCD2345", iat: 123 });
  assert.throws(() => verifyTicketToken(`${token}x`), {
    code: "INVALID"
  });
  assert.throws(() => signTicketToken("ABCD2345", {
    secret: process.env.JWT_SECRET
  }), /must differ from JWT_SECRET/);
});

test("ticket token secret is required and has no production fallback", () => {
  const savedSecret = process.env.TICKET_TOKEN_SECRET;
  try {
    delete process.env.TICKET_TOKEN_SECRET;
    assert.throws(assertTicketTokenSecret, /TICKET_TOKEN_SECRET must be set/);
  } finally {
    process.env.TICKET_TOKEN_SECRET = savedSecret;
  }
});

test("duplicate check-in is rejected and reports the first check-in time", async () => {
  const fixture = await createPaidBooking();
  try {
    const code = fixture.service.createCode(fixture.booking);
    const first = await fixture.service.checkIn(code);
    assert.equal(first.status, "checked_in");
    await assert.rejects(fixture.service.checkIn(code), (error) => {
      assert.equal(error.code, "DUPLICATE_SCAN");
      assert.match(error.message, new RegExp(first.checkedInAt));
      assert.equal(error.details.firstUsedAt, first.checkedInAt);
      return true;
    });
  } finally {
    fixture.database.close();
  }
});

test("cancelled booking codes are rejected", async () => {
  const fixture = await createPaidBooking();
  try {
    const code = fixture.service.createCode(fixture.booking);
    await fixture.repository.transitionBooking(
      fixture.booking.reference,
      "paid",
      { status: "cancelled" }
    );
    await assert.rejects(fixture.service.checkIn(code), {
      code: "BOOKING_CANCELLED"
    });
  } finally {
    fixture.database.close();
  }
});

test("refunded booking codes are rejected", async () => {
  const fixture = await createPaidBooking();
  try {
    const code = fixture.service.createCode(fixture.booking);
    await fixture.repository.transitionBooking(
      fixture.booking.reference,
      "paid",
      { status: "refunded" }
    );
    await assert.rejects(fixture.service.checkIn(code), {
      code: "BOOKING_REFUNDED"
    });
  } finally {
    fixture.database.close();
  }
});

test("a paid ticket cannot be checked in at another event", async () => {
  const fixture = await createPaidBooking();
  try {
    const code = fixture.service.createCode(fixture.booking);
    await assert.rejects(
      fixture.service.checkIn(code, newId()),
      { code: "EVENT_MISMATCH" }
    );
    assert.equal(
      (await fixture.repository.getBooking(fixture.booking.reference)).status,
      "paid"
    );
    assert.equal(
      (await fixture.service.checkIn(code, fixture.booking.eventId)).status,
      "checked_in"
    );
  } finally {
    fixture.database.close();
  }
});

test("simultaneous scans admit exactly one staff request", async () => {
  const fixture = await createPaidBooking();
  try {
    const code = fixture.service.createCode(fixture.booking);
    const results = await Promise.allSettled([
      fixture.service.checkIn(code),
      fixture.service.checkIn(code)
    ]);

    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    const rejected = results.find((result) => result.status === "rejected");
    assert.equal(rejected.reason.code, "DUPLICATE_SCAN");
    assert.equal(
      (await fixture.repository.getBooking(fixture.booking.reference)).status,
      "checked_in"
    );
  } finally {
    fixture.database.close();
  }
});

test("check-in route rejects attendees and includes security headers", async (t) => {
  const fixture = await createPaidBooking();
  const server = createHttpServer({
    authService: {
      signup: async () => ({}),
      login: async () => ({}),
      getCurrentUser: async () => ({})
    },
    eventService: {},
    bookingService: {
      listBookings: async () => [
        fixture.booking,
        { ...fixture.booking, reference: newReference(), status: "refunded" }
      ]
    },
    checkinService: fixture.service
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    fixture.database.close();
  });

  const url = `http://127.0.0.1:${server.address().port}/api/checkin`;
  const bookingsResponse = await fetch(
    `http://127.0.0.1:${server.address().port}/api/bookings`,
    {
      headers: {
        authorization: `Bearer ${signToken({
          sub: fixture.booking.attendeeId,
          role: "attendee"
        })}`
      }
    }
  );
  const bookings = await bookingsResponse.json();
  assert.equal(bookings.length, 2);
  assert.equal(typeof bookings[0].ticketCode, "string");
  assert.equal(Object.hasOwn(bookings[1], "ticketCode"), false);
  const code = bookings[0].ticketCode;
  const decodedTicket = verifyTicketToken(code);
  assert.equal(decodedTicket.reference, fixture.booking.reference);
  assert.deepEqual(Object.keys(decodedTicket).sort(), ["iat", "reference"]);
  const request = (role) => fetch(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${signToken({ sub: role, role })}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ code, eventId: fixture.booking.eventId })
  });
  const forbiddenResponse = await request("attendee");
  assert.equal(forbiddenResponse.status, 403);
  assert.equal((await forbiddenResponse.json()).error.code, "FORBIDDEN");
  const admittedResponse = await request("staff");
  assert.equal(admittedResponse.status, 200);
  const admitted = await admittedResponse.json();
  assert.equal(admitted.status, "checked_in");
  const duplicateResponse = await request("staff");
  assert.equal(duplicateResponse.status, 409);
  const duplicate = await duplicateResponse.json();
  assert.equal(duplicate.error.code, "DUPLICATE_SCAN");
  assert.equal(duplicate.error.firstUsedAt, admitted.checkedInAt);
  assert.match(forbiddenResponse.headers.get("content-security-policy"), /script-src 'self'/);
  assert.equal(forbiddenResponse.headers.get("x-content-type-options"), "nosniff");
  assert.equal(forbiddenResponse.headers.get("referrer-policy"), "no-referrer");
});

test("rate limiter rejects attempts after the configured per-key limit", () => {
  let now = 0;
  const limiter = createRateLimiter({
    limit: 2,
    windowMs: 1000,
    clock: () => now
  });
  limiter.consume("127.0.0.1");
  limiter.consume("127.0.0.1");
  assert.throws(() => limiter.consume("127.0.0.1"), { code: "RATE_LIMITED" });
  limiter.consume("192.0.2.1");
  now = 1000;
  limiter.consume("127.0.0.1");
});
