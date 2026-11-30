
import {
  createStore,
  createEvent,
  addTier,
  bookTickets,
  cancelBooking,
  joinWaitlist
} from "../src/domain/inventory.js";

import { DomainError } from "../src/domain/errors.js";

// 1. Create the inventory store.
const store = createStore();

// 2. Create an event.
const event = createEvent(store, {
  name: "Tech Conference 2027"
});

console.log("\n=== EVENT CREATED ===");
console.log(`Event: ${event.name}`);

// 3. Create a ticket tier with five tickets.
const tier = addTier(store, event.id, {
  name: "Regular",
  capacity: 5,
  priceKobo: 500000
});

console.log(`Ticket tier: ${tier.name}`);
console.log(`Total capacity: ${tier.capacity}`);

// 4. Customers book all available tickets.
console.log("\n=== CUSTOMERS BOOK TICKETS ===");

const adaBooking = bookTickets(store, event.id, tier.id, {
  attendeeName: "Ada",
  quantity: 3
});

console.log(
  `${adaBooking.attendeeName} booked ${adaBooking.quantity} tickets.`
);

const johnBooking = bookTickets(store, event.id, tier.id, {
  attendeeName: "John",
  quantity: 2
});

console.log(
  `${johnBooking.attendeeName} booked ${johnBooking.quantity} tickets.`
);

console.log(`Available tickets: ${tier.available}`);

// 5. Attempt another booking.
console.log("\n=== BOOKING REFUSED ===");

try {
  bookTickets(store, event.id, tier.id, {
    attendeeName: "Mary",
    quantity: 1
  });
} catch (error) {
  if (error instanceof DomainError) {
    console.log(`Booking refused: ${error.message}`);
    console.log(`Error code: ${error.code}`);
  } else {
    throw error;
  }
}

// 6. Two customers join the waitlist.
console.log("\n=== WAITLIST ===");

joinWaitlist(store, event.id, tier.id, {
  attendeeName: "Mary",
  quantity: 1
});

joinWaitlist(store, event.id, tier.id, {
  attendeeName: "David",
  quantity: 1
});

const queue = store.waitlists.get(tier.id);

console.log(`People waiting: ${queue.size}`);
console.log(`First in line: ${queue.peek().attendeeName}`);

// 7. John cancels his booking.
console.log("\n=== BOOKING CANCELLED ===");

cancelBooking(store, johnBooking.id);

console.log(`${johnBooking.attendeeName}'s booking was cancelled.`);
console.log(`Available tickets: ${tier.available}`);

// 8. Identify the next person in the waitlist.
console.log("\n=== NEXT WAITLIST CUSTOMER ===");

const nextCustomer = queue.dequeue();

if (nextCustomer) {
  console.log(`Next person in line: ${nextCustomer.attendeeName}`);
  console.log(`Tickets requested: ${nextCustomer.quantity}`);
} else {
  console.log("Nobody is waiting.");
}

console.log("\n=== DEMO COMPLETED ===\n");
