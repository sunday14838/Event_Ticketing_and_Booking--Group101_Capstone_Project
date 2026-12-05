import test from "node:test";
import assert from "node:assert/strict";

import { createHttpServer } from "../src/http/app.js";
import { charge } from "../src/lib/mockPaymentGateway.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createEventService } from "../src/services/eventService.js";

test("REST API supports event publishing, booking, payment retries, and cancellation", async (t) => {
  const repository = createMemoryRepository();
  const paymentRequests = [];
  const paymentGateway = {
    async charge(payment) {
      paymentRequests.push(payment);
      return charge(payment);
    }
  };
  const server = createHttpServer({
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
  const request = (path, {
    method = "GET",
    userId,
    body
  } = {}) => {
    const headers = {};

    if (userId) {
      headers["x-user-id"] = userId;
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
      userId: "organizer-1"
    }),
    409,
    "INVALID_STATE"
  );

  await readError(
    await request(`/api/events/${event.id}/tiers`, {
      method: "POST",
      userId: "someone-else",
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

  await readError(
    await request(`/api/bookings/${booking.reference}/pay`, {
      method: "POST",
      userId: "attendee-2",
      body: { decline: false }
    }),
    403,
    "FORBIDDEN"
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
  assert.equal((await repository.getTier(tier.id)).available, 1);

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
});
