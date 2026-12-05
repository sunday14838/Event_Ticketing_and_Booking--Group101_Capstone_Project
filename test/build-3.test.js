import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DomainError } from "../src/domain/errors.js";
import {
  BOOKING_STATES,
  BOOKING_TRANSITIONS,
  assertTransition,
  canTransition
} from "../src/domain/bookingStateMachine.js";
import { createHttpServer } from "../src/http/app.js";
import { createRouter } from "../src/http/router.js";

const expectedStates = [
  "pending",
  "paid",
  "cancelled",
  "refunded",
  "checked_in"
];
const allowedMoves = [
  ["pending", "paid"],
  ["pending", "cancelled"],
  ["paid", "checked_in"],
  ["paid", "refunded"],
  ["paid", "cancelled"]
];

test("booking state machine accepts every allowed transition", () => {
  assert.deepEqual(BOOKING_STATES, expectedStates);
  assert.deepEqual(BOOKING_TRANSITIONS, {
    pending: ["paid", "cancelled"],
    paid: ["checked_in", "refunded", "cancelled"],
    cancelled: [],
    refunded: [],
    checked_in: []
  });

  for (const [from, to] of allowedMoves) {
    assert.equal(canTransition(from, to), true, `${from} -> ${to}`);
    assert.equal(assertTransition(from, to), true, `${from} -> ${to}`);
  }
});

test("booking state machine rejects every other transition with INVALID_TRANSITION", () => {
  const allowed = new Set(allowedMoves.map(([from, to]) => `${from}:${to}`));

  for (const from of expectedStates) {
    for (const to of expectedStates) {
      if (allowed.has(`${from}:${to}`)) {
        continue;
      }

      assert.equal(canTransition(from, to), false, `${from} -> ${to}`);
      assert.throws(
        () => assertTransition(from, to),
        (error) => {
          assert.ok(error instanceof DomainError);
          assert.equal(error.code, "INVALID_TRANSITION");
          return true;
        },
        `${from} -> ${to}`
      );
    }
  }

  assert.equal(canTransition("unknown", "pending"), false);
  assert.equal(canTransition("__proto__", "pending"), false);
  assert.throws(
    () => assertTransition("pending", "unknown"),
    { code: "INVALID_TRANSITION" }
  );
});

test("router matches methods and paths and extracts named parameters", () => {
  const handler = () => "matched";
  const router = createRouter();
  router.add("GET", "/events/:eventId/bookings/:bookingId", handler);

  const match = router.match("get", "/events/event%201/bookings/booking-2");

  assert.equal(match.handler, handler);
  assert.deepEqual(match.params, {
    eventId: "event 1",
    bookingId: "booking-2"
  });
  assert.equal(router.match("POST", "/events/event-1/bookings/booking-2"), null);
  assert.equal(router.match("GET", "/events/event-1"), null);
});

test("HTTP app serves health, JSON errors, and only files inside publicDir", async (t) => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "event-ticketing-"));
  const publicDir = join(temporaryDirectory, "public");
  await mkdir(publicDir);
  await writeFile(join(publicDir, "index.html"), "public content");
  await writeFile(join(temporaryDirectory, "secret.txt"), "outside content");

  const server = createHttpServer({ publicDir });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await rm(temporaryDirectory, { recursive: true, force: true });
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const healthResponse = await fetch(`${baseUrl}/health`);
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), { status: "ok" });

  const publicResponse = await fetch(`${baseUrl}/`);
  assert.equal(publicResponse.status, 200);
  assert.equal(await publicResponse.text(), "public content");

  const badJsonResponse = await fetch(`${baseUrl}/api/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{"
  });
  assert.equal(badJsonResponse.status, 400);
  assert.deepEqual(await badJsonResponse.json(), {
    error: {
      code: "INVALID_JSON",
      message: "Request body must contain valid JSON."
    }
  });

  const missingRouteResponse = await fetch(`${baseUrl}/api/missing`);
  assert.equal(missingRouteResponse.status, 404);
  assert.deepEqual(await missingRouteResponse.json(), {
    error: {
      code: "NOT_FOUND",
      message: "API route not found."
    }
  });

  const traversalResponse = await fetch(`${baseUrl}/..%2fsecret.txt`);
  assert.equal(traversalResponse.status, 404);
  assert.doesNotMatch(await traversalResponse.text(), /outside content/);
});
