import test from "node:test";
import assert from "node:assert/strict";

import { createHttpServer } from "../src/http/app.js";
import { charge } from "../src/lib/mockPaymentGateway.js";
import { signToken } from "../src/lib/token.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuthService } from "../src/services/authService.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createEventService } from "../src/services/eventService.js";

process.env.JWT_SECRET = "test-only-signing-secret";

test("REST API supports event publishing, booking, payment retries, and cancellation", async (t) => {
  const repository = createMemoryRepository();
  const paymentRequests = [];
  const refundRequests = [];
  const paymentGateway = {
    async charge(payment) {
      paymentRequests.push(payment);
      return charge(payment);
    },
    async refund(payment) {
      refundRequests.push(payment);
      return { success: true, refundId: "refund-test" };
    }
  };
  const server = createHttpServer({
    authService: createAuthService(repository),
    eventService: createEventService(repository),
    bookingService: createBookingService(repository, paymentGateway)
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tokens = new Map();
  const request = (path, {
    method = "GET",
    userId,
    token,
    body
  } = {}) => {
    const headers = {};

    if (userId) {
      headers.authorization = `Bearer ${tokens.get(userId)}`;
    } else if (token) {
      headers.authorization = `Bearer ${token}`;
    }

    if (body !== undefined) {
      headers["content-type"] = "application/json";
    }

    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  };
  const readError = async (response, status, code) => {
    assert.equal(response.status, status);
    const payload = await response.json();
    assert.deepEqual(Object.keys(payload), ["error"]);
    assert.deepEqual(Object.keys(payload.error).sort(), ["code", "message"]);
    assert.equal(payload.error.code, code);
    assert.equal(typeof payload.error.message, "string");
    return payload;
  };
  const createAccount = async (alias, email, role) => {
    const response = await request("/api/auth/signup", {
      method: "POST",
      body: { email, password: "correct-horse-42", role }
    });
    assert.equal(response.status, 201);
    const session = await response.json();
    assert.equal(session.user.role, role);
    assert.equal(Object.hasOwn(session.user, "password"), false);
    assert.equal(Object.hasOwn(session.user, "passwordHash"), false);
    const storedUser = await repository.getUserByEmail(email);
    assert.notEqual(storedUser.passwordHash, "correct-horse-42");
    assert.match(storedUser.passwordHash, /^scrypt\$/);
    tokens.set(alias, session.token);
    return session;
  };

  const organizer = await createAccount("organizer-1", "organizer@example.com", "organizer");
  await createAccount("organizer-2", "organizer2@example.com", "organizer");
  const attendee = await createAccount("attendee-1", "attendee@example.com", "attendee");
  await createAccount("attendee-2", "attendee2@example.com", "attendee");
  await createAccount("staff-1", "staff@example.com", "staff");

  const loginResponse = await request("/api/auth/login", {
    method: "POST",
    body: { email: "ORGANIZER@example.com", password: "correct-horse-42" }
  });
  assert.equal(loginResponse.status, 200);
  assert.equal((await loginResponse.json()).user.id, organizer.user.id);

  const wrongPassword = await readError(
    await request("/api/auth/login", {
      method: "POST",
      body: { email: "organizer@example.com", password: "wrong-password" }
    }),
    401,
    "INVALID_CREDENTIALS"
  );
  const unknownEmail = await readError(
    await request("/api/auth/login", {
      method: "POST",
      body: { email: "unknown@example.com", password: "wrong-password" }
    }),
    401,
    "INVALID_CREDENTIALS"
  );
  assert.equal(wrongPassword.error.message, unknownEmail.error.message);

  await readError(
    await request("/api/auth/signup", {
      method: "POST",
      body: { email: "organizer@example.com", password: "another-password", role: "attendee" }
    }),
    409,
    "EMAIL_TAKEN"
  );
  await readError(
    await request("/api/auth/me", { token: "malformed.token.value" }),
    401,
    "UNAUTHENTICATED"
  );
  await readError(
    await request("/api/auth/me", { token: signToken({ sub: attendee.user.id, role: "attendee" }, { expiresInSeconds: -1 }) }),
    401,
    "UNAUTHENTICATED"
  );
  const currentUserResponse = await request("/api/auth/me", { userId: "attendee-1" });
  assert.equal(currentUserResponse.status, 200);
  assert.equal((await currentUserResponse.json()).email, "attendee@example.com");

  await readError(
    await request("/api/events", {
      method: "POST",
      userId: "attendee-1",
      body: { title: "Not allowed", city: "Lagos", venue: "Hall", date: "2027-03-20" }
    }),
    403,
    "FORBIDDEN"
  );

  await readError(
    await request("/api/events", {
      method: "POST",
      body: {
        title: "Lagos Jazz Night",
        city: "Lagos",
        venue: "Civic Centre",
        date: "2027-03-20"
      }
    }),
    401,
    "UNAUTHENTICATED"
  );

  const eventResponse = await request("/api/events", {
    method: "POST",
    userId: "organizer-1",
    body: {
      title: "Lagos Jazz Night",
      city: "Lagos",
      venue: "Civic Centre",
      date: "2027-03-20T17:00:00.000Z"
    }
  });
  assert.equal(eventResponse.status, 201);
  const event = await eventResponse.json();
  assert.equal(event.published, false);

  await readError(
    await request(`/api/events/${event.id}/publish`, {
      method: "POST",
      userId: "organizer-2"
    }),
    403,
    "FORBIDDEN"
  );

  await readError(
    await request(`/api/events/${event.id}/publish`, {
      method: "POST",
      userId: "organizer-1"
    }),
    409,
    "INVALID_STATE"
  );

  await readError(
    await request(`/api/events/${event.id}/tiers`, {
      method: "POST",
      userId: "organizer-2",
      body: { name: "General", priceCents: 500, capacity: 3 }
    }),
    403,
    "FORBIDDEN"
  );

  const tierResponse = await request(`/api/events/${event.id}/tiers`, {
    method: "POST",
    userId: "organizer-1",
    body: { name: "General", priceCents: 500, capacity: 3 }
  });
  assert.equal(tierResponse.status, 201);
  const tier = await tierResponse.json();
  assert.equal(tier.available, 3);
  assert.equal(tier.sold, 0);

  const publishResponse = await request(`/api/events/${event.id}/publish`, {
    method: "POST",
    userId: "organizer-1"
  });
  assert.equal(publishResponse.status, 200);
  assert.equal((await publishResponse.json()).published, true);

  const searchResponse = await request(
    "/api/events?q=jazz&city=lagos&maxPriceCents=500&onlyAvailable=true&sortBy=price"
  );
  assert.equal(searchResponse.status, 200);
  assert.deepEqual((await searchResponse.json()).map(({ id }) => id), [event.id]);

  const bookingResponse = await request("/api/bookings", {
    method: "POST",
    userId: "attendee-1",
    body: { eventId: event.id, tierId: tier.id, quantity: 2 }
  });
  assert.equal(bookingResponse.status, 201);
  const booking = await bookingResponse.json();
  assert.equal(booking.status, "pending");
  assert.equal(booking.totalPriceCents, 1000);
  assert.equal(booking.quantity, 2);

  const ownBookings = await request("/api/bookings", { userId: "attendee-1" });
  assert.deepEqual((await ownBookings.json()).map(({ reference }) => reference), [booking.reference]);
  await readError(
    await request(`/api/bookings/${booking.reference}`, { userId: "attendee-2" }),
    404,
    "NOT_FOUND"
  );
  await readError(
    await request(`/api/bookings/${booking.reference}/cancel`, {
      method: "POST",
      userId: "attendee-2"
    }),
    404,
    "NOT_FOUND"
  );
  assert.equal(
    (await (await request(`/api/bookings/${booking.reference}`, { userId: "attendee-1" })).json()).reference,
    booking.reference
  );

  await readError(
    await request(`/api/bookings/${booking.reference}/pay`, {
      method: "POST",
      userId: "attendee-2",
      body: { decline: false }
    }),
    404,
    "NOT_FOUND"
  );
  assert.equal(paymentRequests.length, 0);

  await readError(
    await request(`/api/bookings/${booking.reference}/pay`, {
      method: "POST",
      userId: "attendee-1",
      body: { decline: true, cardNumber: "not-forwarded" }
    }),
    402,
    "PAYMENT_DECLINED"
  );
  assert.equal((await repository.getBooking(booking.reference)).status, "pending");
  assert.equal(Object.hasOwn(paymentRequests[0], "cardNumber"), false);

  const payResponse = await request(`/api/bookings/${booking.reference}/pay`, {
    method: "POST",
    userId: "attendee-1",
    body: { decline: false }
  });
  assert.equal(payResponse.status, 200);
  assert.equal((await payResponse.json()).status, "paid");
  assert.ok(paymentRequests[1].amountCents === 1000);

  await readError(
    await request(`/api/bookings/${booking.reference}/pay`, {
      method: "POST",
      userId: "attendee-1",
      body: { decline: false }
    }),
    409,
    "INVALID_TRANSITION"
  );
  assert.equal(paymentRequests.length, 2);

  const paidCancelResponse = await request(`/api/bookings/${booking.reference}/cancel`, {
      method: "POST",
      userId: "attendee-1"
    });
  assert.equal(paidCancelResponse.status, 200);
  const refundedBooking = await paidCancelResponse.json();
  assert.equal(refundedBooking.status, "refunded");
  assert.equal(refundedBooking.refundAmountCents, 1000);
  assert.equal(refundedBooking.refundId, "refund-test");
  assert.equal((await repository.getTier(tier.id)).available, 3);
  await readError(
    await request(`/api/bookings/${booking.reference}/cancel`, {
      method: "POST",
      userId: "attendee-1"
    }),
    409,
    "INVALID_TRANSITION"
  );

  const unpaidBookingResponse = await request("/api/bookings", {
    method: "POST",
    userId: "attendee-1",
    body: { eventId: event.id, tierId: tier.id, quantity: 1 }
  });
  const unpaidBooking = await unpaidBookingResponse.json();
  assert.equal(unpaidBooking.status, "pending");

  const cancelResponse = await request(
    `/api/bookings/${unpaidBooking.reference}/cancel`,
    { method: "POST", userId: "attendee-1" }
  );
  assert.equal(cancelResponse.status, 200);
  assert.equal((await cancelResponse.json()).status, "cancelled");
  assert.equal((await repository.getTier(tier.id)).available, 3);

  await readError(
    await request(`/api/bookings/${unpaidBooking.reference}/pay`, {
      method: "POST",
      userId: "attendee-1",
      body: { decline: false }
    }),
    409,
    "INVALID_TRANSITION"
  );
  assert.equal(paymentRequests.length, 2);
  assert.equal(refundRequests.length, 1);
  assert.equal(refundRequests[0].amountCents, 1000);

  await readError(
    await request(`/api/events/${event.id}/unpublish`, {
      method: "POST",
      userId: "organizer-2"
    }),
    403,
    "FORBIDDEN"
  );
  const unpublishResponse = await request(`/api/events/${event.id}/unpublish`, {
    method: "POST",
    userId: "organizer-1"
  });
  assert.equal(unpublishResponse.status, 200);
  assert.equal((await unpublishResponse.json()).published, false);
  assert.deepEqual(
    (await (await request("/api/events?q=jazz")).json()).map(({ id }) => id),
    []
  );
});
