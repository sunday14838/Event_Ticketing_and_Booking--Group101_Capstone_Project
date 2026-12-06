import { cancelBooking, getEvent, listMyBookings } from "../api.js";
import { el, formatPriceCents } from "../ui.js";
import { getToken } from "../session.js";

const status = document.querySelector("#tickets-status");
const ticketList = document.querySelector("#ticket-list");

function loginLink() {
  const next = `./tickets.html`;
  return el("a", { href: `./login.html?next=${encodeURIComponent(next)}` }, "Log in");
}

async function renderBooking(booking) {
  const event = await getEvent(booking.eventId);
  const tier = event.tiers.find((item) => item.id === booking.tierId);
  if (!tier) {
    throw new Error("The ticket tier for this booking could not be found.");
  }
  const eventTitle = event.title;
  const tierName = tier.name;

  const card = el("article", { className: "ticket-card" }, [
    el("div", {}, [
      el("p", { className: "event-city", textContent: booking.status }),
      el("h2", { textContent: eventTitle }),
      el("p", { textContent: `${booking.quantity} × ${tierName}` }),
      el("p", { textContent: `Reference: ${booking.reference}` }),
      el("p", { className: "booking-total", textContent: formatPriceCents(booking.totalPriceCents) })
    ]),
    el("a", {
      className: "text-link",
      href: `./event.html?id=${encodeURIComponent(booking.eventId)}`
    }, "View event")
  ]);

  if (booking.status === "pending") {
    const cancelButton = el("button", { className: "button button-danger", type: "button" }, "Cancel booking");
    cancelButton.addEventListener("click", async () => {
      cancelButton.disabled = true;
      status.textContent = "Cancelling booking...";
      try {
        await cancelBooking(booking.reference);
        status.textContent = "Booking cancelled.";
        await loadTickets();
      } catch (error) {
        status.textContent = error?.message ?? "Could not cancel this booking.";
        cancelButton.disabled = false;
      }
    });
    card.appendChild(cancelButton);
  }

  return card;
}

async function loadTickets() {
  status.textContent = "Loading your tickets...";
  ticketList.replaceChildren();
  if (!getToken()) {
    status.textContent = "Log in to view your tickets.";
    ticketList.appendChild(loginLink());
    return;
  }

  try {
    const bookings = await listMyBookings();
    if (bookings.length === 0) {
      status.textContent = "You do not have any bookings yet.";
      return;
    }
    const cards = await Promise.all(bookings.map(renderBooking));
    ticketList.replaceChildren(...cards);
    status.textContent = `${bookings.length} booking${bookings.length === 1 ? "" : "s"}`;
  } catch (error) {
    status.textContent = error?.message ?? "Could not load your tickets.";
    if (error?.code === "UNAUTHENTICATED") {
      ticketList.appendChild(loginLink());
    }
  }
}

loadTickets();
