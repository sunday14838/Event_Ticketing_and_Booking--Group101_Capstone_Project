import test from "node:test";
import assert from "node:assert/strict";

import { calculateRefund } from "../src/domain/refundPolicy.js";
import { newId, newReference } from "../src/domain/ids.js";
import { createHttpServer } from "../src/http/app.js";
import { createClock } from "../src/lib/clock.js";
import { signToken } from "../src/lib/token.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createBookingService } from "../src/services/bookingService.js";
import { runMaintenance, DEFAULT_HOLD_TIME_MS } from "../src/jobs/maintenance.js";
import { createSeatService } from "../src/services/seatService.js";
import { createWaitlistService } from "../src/services/waitlistService.js";

process.env.JWT_SECRET = "build-eight-test-secret";
const DAY_MS = 24 * 60 * 60 * 1000;

async function assertCode(operation, code) {
  let result;
  try {
    result = operation();
  } catch (error) {
    assert.equal(error.code, code);
    return;
  }
  if (result && typeof result.then === "function") {
    await assert.rejects(result, (error) => {
      assert.equal(error.code, code);
      return true;
    });
    return;
  }
  assert.fail(`Expected ${code} error.`);
}

async function createFixture({
  now = new Date("2027-01-01T12:00:00.000Z"),
  startsAt = "2027-02-01T12:00:00.000Z",
  capacity = 1,
  sold = capacity
} = {}) {
  let currentTime = new Date(now);
  const clock = createClock(() => currentTime);
  const repository = createMemoryRepository();
  const event = {
    id: newId(),
    organizerId: newId(),
    title: "Build 8 Event",
    city: "Lagos",
    venue: "Hall",
    date: startsAt,
    published: true
  };
  await repository.createEvent(event);
  const tier = await repository.createTier({
    id: newId(),
    eventId: event.id,
    name: "General",
    priceCents: 999,
    capacity,
    sold,
    available: capacity - sold
  });
  const seatService = createSeatService(repository, {
    clock,
    offerTimeMs: 15 * 60 * 1000
  });
  const waitlistService = createWaitlistService(repository, seatService, { clock });
  const bookingService = createBookingService(repository, {
    async charge() {
      return { success: true, transactionId: newId() };
    },
    async refund({ amountCents }) {
      return { success: true, refundId: newId(), amountCents };
    }
  }, { clock, seatService });

  return {
    repository,
    event,
    tier,
    clock,
    seatService,
    waitlistService,
    bookingService,
    advance(milliseconds) {
      currentTime = new Date(currentTime.getTime() + milliseconds);
    },
    setTime(value) {
      currentTime = new Date(value);
    }
  };
}

test("refund policy covers the exact 7-day and 2-day boundaries and floors cents", async () => {
  const now = new Date("2027-01-01T12:00:00.000Z");
  const refundAt = (millisecondsBeforeStart) => calculateRefund({
    amountCents: 999,
    startsAt: new Date(now.getTime() + millisecondsBeforeStart),
    now
  });

  assert.equal(refundAt(7 * DAY_MS), 999);
  assert.equal(refundAt(6 * DAY_MS + 23 * 60 * 60 * 1000), 499);
  assert.equal(refundAt(2 * DAY_MS), 499);
  assert.equal(refundAt(1 * DAY_MS + 23 * 60 * 60 * 1000), 0);
  await assertCode(() => calculateRefund({
    amountCents: 999,
    startsAt: now,
    now
  }), "EVENT_STARTED");
});

test("a paid booking is refunded and released once when cancellation is repeated", async () => {
  const fixture = await createFixture({
    capacity: 2,
    sold: 1,
    startsAt: "2027-01-11T12:00:00.000Z"
  });
  const attendeeId = newId();
  const booking = await fixture.repository.createBooking({
    id: newId(),
    reference: newReference(),
    attendeeId,
    eventId: fixture.event.id,
    tierId: fixture.tier.id,
    quantity: 1,
    totalPriceCents: 999,
    status: "paid",
    createdAt: fixture.clock.now().toISOString()
  });
  let refundCalls = 0;
  const bookingService = createBookingService(fixture.repository, {
    async charge() {
      return { success: true };
    },
    async refund({ amountCents }) {
      refundCalls += 1;
      return { success: true, refundId: "refund-one", amountCents };
    }
  }, { clock: fixture.clock, seatService: fixture.seatService });

  const refunded = await bookingService.cancelBooking(attendeeId, booking.reference);
  assert.equal(refunded.status, "refunded");
  assert.equal(refunded.refundAmountCents, 999);
  assert.equal(refundCalls, 1);
  assert.equal((await fixture.repository.getTier(fixture.tier.id)).sold, 0);
  assert.equal((await fixture.repository.getTier(fixture.tier.id)).available, 2);

  await assertCode(
    () => bookingService.cancelBooking(attendeeId, booking.reference),
    "INVALID_TRANSITION"
  );
  assert.equal(refundCalls, 1);
  assert.equal((await fixture.repository.getTier(fixture.tier.id)).available, 2);
});

test("waitlist entries keep FIFO order and an expired offer passes held seats to the next attendee", async () => {
  const fixture = await createFixture({ capacity: 1, sold: 1 });
  const attendees = [newId(), newId(), newId()];
  const entries = [];

  for (const attendeeId of attendees) {
    entries.push(await fixture.waitlistService.join(attendeeId, {
      eventId: fixture.event.id,
      tierId: fixture.tier.id,
      quantity: 1
    }));
  }
  await assertCode(
    () => fixture.waitlistService.join(attendees[0], {
      eventId: fixture.event.id,
      tierId: fixture.tier.id,
      quantity: 1
    }),
    "ALREADY_ON_WAITLIST"
  );

  const freeSeatOffers = await fixture.seatService.releaseSeats(fixture.tier.id, 1);
  assert.deepEqual(freeSeatOffers.map((offer) => offer.id), [entries[0].id]);
  assert.equal((await fixture.repository.getTier(fixture.tier.id)).available, 0);
  assert.equal((await fixture.repository.getTier(fixture.tier.id)).sold, 1);

  fixture.advance(15 * 60 * 1000);
  assert.equal(await fixture.seatService.expireOffer(entries[0].id), true);
  assert.equal((await fixture.repository.getWaitlistEntry(entries[0].id)).status, "expired");
  assert.equal((await fixture.repository.getWaitlistEntry(entries[1].id)).status, "offered");
  assert.equal((await fixture.repository.getWaitlistEntry(entries[2].id)).status, "waiting");
  await assertCode(
    () => fixture.waitlistService.accept(attendees[0], entries[0].id),
    "OFFER_EXPIRED"
  );

  const acceptedBooking = await fixture.waitlistService.accept(attendees[1], entries[1].id);
  assert.equal(acceptedBooking.attendeeId, attendees[1]);
  assert.equal(acceptedBooking.status, "pending");
  assert.equal((await fixture.repository.getTier(fixture.tier.id)).available, 0);
  assert.equal((await fixture.repository.getTier(fixture.tier.id)).sold, 1);
});

test("waitlist refuses available tiers and maintenance expires only old pending bookings", async () => {
  const openFixture = await createFixture({ capacity: 2, sold: 1 });
  await assertCode(
    () => openFixture.waitlistService.join(newId(), {
      eventId: openFixture.event.id,
      tierId: openFixture.tier.id,
      quantity: 1
    }),
    "NOT_SOLD_OUT"
  );

  const fixture = await createFixture({
    capacity: 2,
    sold: 2,
    now: new Date("2027-01-01T12:30:00.000Z")
  });
  const attendeeId = newId();
  const pending = await fixture.repository.createBooking({
    id: newId(),
    reference: newReference(),
    attendeeId,
    eventId: fixture.event.id,
    tierId: fixture.tier.id,
    quantity: 1,
    totalPriceCents: 999,
    status: "pending",
    createdAt: new Date(fixture.clock.now().getTime() - DEFAULT_HOLD_TIME_MS - 1).toISOString()
  });
  const paid = await fixture.repository.createBooking({
    id: newId(),
    reference: newReference(),
    attendeeId: newId(),
    eventId: fixture.event.id,
    tierId: fixture.tier.id,
    quantity: 1,
    totalPriceCents: 999,
    status: "paid",
    createdAt: new Date(fixture.clock.now().getTime() - DEFAULT_HOLD_TIME_MS * 10).toISOString()
  });
  const waitingAttendee = newId();
  const waiting = await fixture.waitlistService.join(waitingAttendee, {
    eventId: fixture.event.id,
    tierId: fixture.tier.id,
    quantity: 1
  });

  const result = await runMaintenance({
    repository: fixture.repository,
    seatService: fixture.seatService,
    clock: fixture.clock
  });
  assert.deepEqual(result.cancelledBookings.map((booking) => booking.reference), [pending.reference]);
  assert.equal((await fixture.repository.getBooking(pending.reference)).expiredAt, fixture.clock.now().toISOString());
  assert.equal((await fixture.repository.getBooking(paid.reference)).status, "paid");
  assert.equal((await fixture.repository.getWaitlistEntry(waiting.id)).status, "offered");
  assert.equal((await fixture.repository.getTier(fixture.tier.id)).available, 0);

  await assertCode(
    () => fixture.bookingService.payBooking(attendeeId, pending.reference, { decline: false }),
    "BOOKING_EXPIRED"
  );
});

test("waitlist HTTP routes authenticate attendees and accept only their own active offers", async (t) => {
  const fixture = await createFixture();
  const attendees = [newId(), newId()];
  const tokens = attendees.map((id) => signToken({ sub: id, role: "attendee" }));
  const appServices = {
    authService: {
      signup: async () => ({}),
      login: async () => ({}),
      getCurrentUser: async () => ({})
    },
    eventService: {},
    bookingService: {},
    waitlistService: fixture.waitlistService
  };
  const server = createHttpServer(appServices);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = (path, token, options = {}) => fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      authorization: `Bearer ${token}`,
      ...(options.body ? { "content-type": "application/json" } : {})
    }
  });

  const firstJoin = await request("/api/waitlist", tokens[0], {
    method: "POST",
    body: JSON.stringify({ eventId: fixture.event.id, tierId: fixture.tier.id, quantity: 1 })
  });
  assert.equal(firstJoin.status, 201);
  const firstEntry = await firstJoin.json();
  const secondJoin = await request("/api/waitlist", tokens[1], {
    method: "POST",
    body: JSON.stringify({ eventId: fixture.event.id, tierId: fixture.tier.id, quantity: 1 })
  });
  const secondEntry = await secondJoin.json();

  await fixture.seatService.releaseSeats(fixture.tier.id, 1);
  const crossUserAccept = await request(`/api/waitlist/${firstEntry.id}/accept`, tokens[1], {
    method: "POST"
  });
  assert.equal(crossUserAccept.status, 404);
  const expiredAt = (await fixture.repository.getWaitlistEntry(firstEntry.id)).offerExpiresAt;
  assert.ok(expiredAt);

  const offers = await request("/api/waitlist/offers", tokens[0]);
  assert.deepEqual((await offers.json()).map((offer) => offer.id), [firstEntry.id]);
  const accepted = await request(`/api/waitlist/${firstEntry.id}/accept`, tokens[0], {
    method: "POST"
  });
  assert.equal(accepted.status, 201);
  assert.equal((await accepted.json()).attendeeId, attendees[0]);
  assert.equal((await fixture.repository.getWaitlistEntry(secondEntry.id)).status, "waiting");
});
