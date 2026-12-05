import test from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "../src/domain/errors.js";
import {
  addTier,
  bookTickets,
  createEvent,
  createStore,
  listEventSummaries,
  publishEvent,
  unpublishEvent
} from "../src/domain/inventory.js";
import {
  filterEvents,
  searchEvents,
  sortEvents
} from "../src/domain/eventSearch.js";
import { mergeSort } from "../src/domain/sorting.js";

function assertDomainCode(operation, code) {
  assert.throws(operation, (error) => {
    assert.ok(error instanceof DomainError);
    assert.equal(error.code, code);
    return true;
  });
}

function buildEvent(store, details, tierDetails = { name: "General", capacity: 4, priceCents: 500 }) {
  const event = createEvent(store, details);

  if (tierDetails) {
    addTier(store, event.id, tierDetails);
  }

  return event;
}

function summary({
  id,
  title,
  city = "Lagos",
  venue = "Main Hall",
  date = "2026-12-05T17:00:00.000Z",
  prices = [500],
  available = [3]
}) {
  return {
    id,
    title,
    city,
    venue,
    date,
    tiers: prices.map((priceCents, index) => ({
      priceCents,
      available: available[index] ?? 0
    }))
  };
}

test("S02: creates an event with the required details as a hidden draft with an id", () => {
  const store = createStore();
  const event = createEvent(store, {
    title: "Lagos Tech Meetup",
    city: "Lagos",
    venue: "Civic Centre",
    date: "2026-12-05T17:00:00.000Z"
  });

  assert.ok(event.id);
  assert.equal(event.published, false);
  assert.equal(store.events.get(event.id), event);
  assert.deepEqual(listEventSummaries(store), []);
  assert.equal(listEventSummaries(store, { publishedOnly: false })[0].title, event.title);
});

test("S02: missing title or city and an impossible date reject without saving", () => {
  const store = createStore();
  const details = {
    title: "Lagos Tech Meetup",
    city: "Lagos",
    venue: "Civic Centre",
    date: "2026-12-05"
  };

  for (const invalid of [
    (({ title, ...rest }) => rest)(details),
    { ...details, title: "" },
    { ...details, city: undefined },
    { ...details, city: "" },
    { ...details, date: "2026-02-30" }
  ]) {
    assertDomainCode(() => createEvent(store, invalid), "VALIDATION");
  }

  assert.equal(store.events.size, 0);
});

test("S03: a tier stores whole-unit pricing, zero sold, and its remaining capacity", () => {
  const store = createStore();
  const event = buildEvent(store, { name: "Legacy-compatible event" }, null);
  const tier = addTier(store, event.id, {
    name: "General",
    capacity: 100,
    priceCents: 500000
  });

  assert.equal(tier.sold, 0);
  assert.equal(tier.available, 100);
  assert.equal(tier.priceCents, 500000);
});

test("S03: fractional prices and capacities below one reject with VALIDATION", () => {
  const store = createStore();
  const event = buildEvent(store, { name: "Tier validation" }, null);

  assertDomainCode(
    () => addTier(store, event.id, { name: "General", capacity: 1, priceCents: 1.5 }),
    "VALIDATION"
  );
  assertDomainCode(
    () => addTier(store, event.id, { name: "General", capacity: 0, priceCents: 100 }),
    "VALIDATION"
  );
  assert.equal(event.tiers.size, 0);
});

test("S03: adding a tier to a missing event rejects with NOT_FOUND", () => {
  assertDomainCode(
    () => addTier(createStore(), "missing-event", { name: "General", capacity: 1, priceCents: 100 }),
    "NOT_FOUND"
  );
});

test("S04: publishing an event with a tier makes it visible on the public list", () => {
  const store = createStore();
  const event = buildEvent(store, { name: "Ready to publish" });

  assert.equal(listEventSummaries(store).length, 0);
  publishEvent(store, event.id);

  assert.equal(event.published, true);
  assert.equal(listEventSummaries(store)[0].id, event.id);
});

test("S04: publishing without ticket tiers rejects and leaves the event hidden", () => {
  const store = createStore();
  const event = buildEvent(store, { name: "No tiers" }, null);

  assertDomainCode(() => publishEvent(store, event.id), "INVALID_STATE");
  assert.equal(event.published, false);
  assert.deepEqual(listEventSummaries(store), []);
});

test("S04: unpublishing hides an event from the public list", () => {
  const store = createStore();
  const event = buildEvent(store, { name: "Going private" });
  publishEvent(store, event.id);
  unpublishEvent(store, event.id);

  assert.equal(event.published, false);
  assert.deepEqual(listEventSummaries(store), []);
});

test("S05: query matches title or venue without case sensitivity", () => {
  const events = [
    summary({ id: "lagos", title: "Lagos Tech Meetup" }),
    summary({ id: "abuja", title: "Abuja Jazz Night", venue: "City Arena" })
  ];

  assert.deepEqual(filterEvents(events, { q: "JAZZ" }).map((event) => event.id), ["abuja"]);
  assert.deepEqual(filterEvents(events, { q: "arena" }).map((event) => event.id), ["abuja"]);
});

test("S05: city matching is exact and case-insensitive", () => {
  const events = [
    summary({ id: "lagos", title: "Lagos event", city: "Lagos" }),
    summary({ id: "lagos-island", title: "Lagos Island event", city: "Lagos Island" }),
    summary({ id: "abuja", title: "Abuja event", city: "Abuja" })
  ];

  assert.deepEqual(filterEvents(events, { city: "lagos" }).map((event) => event.id), ["lagos"]);
});

test("S05: price filter uses the cheapest tier, excludes no-tier events, then sorts cheapest first", () => {
  const events = [
    summary({ id: "mid", title: "Mid", prices: [600, 450] }),
    summary({ id: "cheap", title: "Cheap", prices: [300] }),
    summary({ id: "no-price", title: "No price", prices: [] }),
    summary({ id: "too-high", title: "Too high", prices: [700] })
  ];

  assert.deepEqual(
    searchEvents(events, { maxPriceCents: 500 }, "price").map((event) => event.id),
    ["cheap", "mid"]
  );
});

test("S05: date sorting is earliest first and same-day events are in title order", () => {
  const events = [
    summary({ id: "zulu", title: "Zulu", date: "2026-12-05T12:00:00.000Z" }),
    summary({ id: "earlier", title: "Later title", date: "2026-12-04T12:00:00.000Z" }),
    summary({ id: "alpha", title: "Alpha", date: "2026-12-05T09:00:00.000Z" })
  ];

  assert.deepEqual(sortEvents(events, "date").map((event) => event.id), [
    "earlier",
    "alpha",
    "zulu"
  ]);
});

test("S05: date-only upper bound includes events throughout that day", () => {
  const events = [
    summary({ id: "same-day", title: "Evening", date: "2026-12-05T17:00:00.000Z" }),
    summary({ id: "next-day", title: "Tomorrow", date: "2026-12-06T00:00:00.000Z" })
  ];

  assert.deepEqual(filterEvents(events, { to: "2026-12-05" }).map((event) => event.id), [
    "same-day"
  ]);
  assert.deepEqual(filterEvents(events, { from: "2026-12-05" }).map((event) => event.id), [
    "same-day",
    "next-day"
  ]);
});

test("S05: bad dates, fractional prices, and unknown sorts reject with VALIDATION", () => {
  const events = [summary({ id: "one", title: "One" })];

  assertDomainCode(() => filterEvents(events, { from: "not-a-date" }), "VALIDATION");
  assertDomainCode(() => filterEvents(events, { to: "2026-02-30" }), "VALIDATION");
  assertDomainCode(() => filterEvents(events, { maxPriceCents: 1.25 }), "VALIDATION");
  assertDomainCode(() => sortEvents(events, "random"), "VALIDATION");
  assertDomainCode(() => searchEvents(events, {}, "random"), "VALIDATION");
});

test("S05: filtering and sorting return new lists without changing the source", () => {
  const events = [
    summary({ id: "second", title: "Second", prices: [200] }),
    summary({ id: "first", title: "First", prices: [100] })
  ];
  const original = structuredClone(events);

  const filtered = filterEvents(events, { city: "lagos" });
  const sorted = sortEvents(events, "price");
  const searched = searchEvents(events, { q: "first" }, "date");

  assert.notStrictEqual(filtered, events);
  assert.notStrictEqual(sorted, events);
  assert.notStrictEqual(searched, events);
  assert.deepEqual(events, original);
});

test("S05: price ties sort by title then id, availability sorts most seats first, and no-price sorts last", () => {
  const events = [
    summary({ id: "b", title: "Same", prices: [], available: [] }),
    summary({ id: "c", title: "Zulu", prices: [100], available: [5] }),
    summary({ id: "a", title: "Same", prices: [100], available: [2] }),
    summary({ id: "b-priced", title: "Same", prices: [100], available: [1] }),
    summary({ id: "d", title: "Alpha", prices: [100], available: [8] })
  ];

  assert.deepEqual(sortEvents(events, "price").map((event) => event.id), [
    "d",
    "a",
    "b-priced",
    "c",
    "b"
  ]);
  assert.deepEqual(
    sortEvents(events, "availability").map((event) => event.id),
    ["d", "c", "a", "b-priced", "b"]
  );
  assert.deepEqual(filterEvents(events, { onlyAvailable: true }).map((event) => event.id), [
    "c",
    "a",
    "b-priced",
    "d"
  ]);
});

test("S05: empty lists remain empty through filter, sort, and search", () => {
  const empty = [];

  assert.deepEqual(filterEvents(empty, {}), []);
  assert.deepEqual(sortEvents(empty, "date"), []);
  assert.deepEqual(searchEvents(empty, {}, "price"), []);
});

test("S06: booking two seats from a published event charges whole units and leaves one seat", () => {
  const store = createStore();
  const event = buildEvent(
    store,
    { title: "Bookable", city: "Lagos", venue: "Hall", date: "2026-12-05" },
    { name: "General", capacity: 3, priceCents: 250 }
  );
  const tier = [...event.tiers.values()][0];
  publishEvent(store, event.id);

  const booking = bookTickets(store, event.id, tier.id, {
    attendeeName: "Attendee",
    quantity: 2
  });

  assert.equal(booking.quantity, 2);
  assert.equal(booking.totalPriceCents, 500);
  assert.equal(booking.totalPriceKobo, 500);
  assert.equal(booking.status, "CONFIRMED");
  assert.equal(tier.available, 1);
  assert.equal(tier.sold, 2);
});

test("S06: booking more than the remaining inventory rejects with SOLD_OUT and changes nothing", () => {
  const store = createStore();
  const event = buildEvent(store, { name: "Almost sold out" }, {
    name: "General",
    capacity: 1,
    priceKobo: 250
  });
  const tier = [...event.tiers.values()][0];
  const bookingsBefore = store.bookings.size;

  assertDomainCode(
    () => bookTickets(store, event.id, tier.id, { attendeeName: "Attendee", quantity: 2 }),
    "SOLD_OUT"
  );
  assert.equal(tier.available, 1);
  assert.equal(tier.sold, 0);
  assert.equal(store.bookings.size, bookingsBefore);
});

test("S06: zero, negative, fractional, and over-limit quantities reject with VALIDATION", () => {
  const store = createStore();
  const event = buildEvent(store, { name: "Quantity validation" });
  const tier = [...event.tiers.values()][0];

  for (const quantity of [0, -1, 1.5, 11]) {
    assertDomainCode(
      () => bookTickets(store, event.id, tier.id, { attendeeName: "Attendee", quantity }),
      "VALIDATION"
    );
  }

  assert.equal(tier.available, 4);
  assert.equal(tier.sold, 0);
  assert.equal(store.bookings.size, 0);
});

test("mergeSort returns a stable, new ordering without mutating its input", () => {
  const items = [
    { key: 1, original: "first" },
    { key: 0, original: "middle" },
    { key: 1, original: "last" }
  ];
  const original = [...items];
  const sorted = mergeSort(items, (left, right) => left.key - right.key);

  assert.notStrictEqual(sorted, items);
  assert.deepEqual(sorted.map((item) => item.original), ["middle", "first", "last"]);
  assert.deepEqual(items, original);
});
