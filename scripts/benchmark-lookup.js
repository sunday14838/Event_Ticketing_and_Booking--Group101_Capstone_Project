
import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";

const TOTAL_BOOKINGS = 100_000;
const LOOKUP_ITERATIONS = 10_000;

const bookingsArray = [];
const bookingsMap = new Map();

// 1. Generate sample bookings.
console.log("Preparing benchmark data...");

for (let i = 0; i < TOTAL_BOOKINGS; i++) {
  const booking = {
    id: randomUUID(),
    reference: `BOOKING-${i}`,
    attendeeName: `Attendee ${i}`
  };

  bookingsArray.push(booking);
  bookingsMap.set(booking.reference, booking);
}

// 2. Select a reference near the end of the collection.
const targetReference = `BOOKING-${TOTAL_BOOKINGS - 1}`;

// 3. Warm up both lookup methods.
for (let i = 0; i < 100; i++) {
  bookingsArray.find(
    (booking) => booking.reference === targetReference
  );

  bookingsMap.get(targetReference);
}

// 4. Benchmark Array.find().
let arrayResult;

const arrayStart = performance.now();

for (let i = 0; i < LOOKUP_ITERATIONS; i++) {
  arrayResult = bookingsArray.find(
    (booking) => booking.reference === targetReference
  );
}

const arrayEnd = performance.now();

// 5. Benchmark Map.get().
let mapResult;

const mapStart = performance.now();

for (let i = 0; i < LOOKUP_ITERATIONS; i++) {
  mapResult = bookingsMap.get(targetReference);
}

const mapEnd = performance.now();

const arrayTime = arrayEnd - arrayStart;
const mapTime = mapEnd - mapStart;

// 6. Display results.
console.log("\n=== BOOKING LOOKUP BENCHMARK ===");

console.log(`Total bookings: ${TOTAL_BOOKINGS.toLocaleString()}`);
console.log(`Lookup iterations: ${LOOKUP_ITERATIONS.toLocaleString()}`);

console.log("\nArray.find():");
console.log(`Time: ${arrayTime.toFixed(3)} ms`);

console.log("\nMap.get():");
console.log(`Time: ${mapTime.toFixed(3)} ms`);

console.log("\n=== COMPARISON ===");

if (mapTime > 0) {
  console.log(
    `Map.get() was approximately ${(arrayTime / mapTime).toFixed(2)} times faster.`
  );
}

console.log(
  "\nResults verified:",
  arrayResult === mapResult
);
