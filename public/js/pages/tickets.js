import {
  acceptWaitlistOffer,
  cancelBooking,
  getEvent,
  getRefundQuote,
  listMyBookings,
  listWaitlistOffers
} from "../api.js";
import { el, formatPriceCents } from "../ui.js";
import { getToken, clearSession, getStoredUser } from "../session.js";

const status = document.querySelector("#tickets-status");
const ticketList = document.querySelector("#ticket-list");
let offerCountdownInterval = null;

function loginLink() {
  const next = `./tickets.html`;
  return el("a", { href: `./login.html?next=${encodeURIComponent(next)}` }, "Log in");
}

async function renderBooking(booking) {
  let eventTitle = `Event ${booking.eventId}`;
  let tierName = `Tier ${booking.tierId}`;
  try {
    const event = await getEvent(booking.eventId);
    eventTitle = event.title;
    tierName = event.tiers.find((item) => item.id === booking.tierId)?.name ?? tierName;
  } catch (error) {
    if (error?.code !== "NOT_FOUND") {
      throw error;
    }
  }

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

  if (booking.status === "paid" && booking.ticketCode) {
    const qrCanvas = el("canvas", {
      className: "ticket-qr-canvas",
      "aria-label": `QR ticket for booking ${booking.reference}`
    });
    await window.QRCode.toCanvas(qrCanvas, booking.ticketCode);
    card.appendChild(el("div", { className: "ticket-qr" }, [
      el("p", { className: "event-city", textContent: "Scan at the door" }),
      qrCanvas
    ]));
  }

  if (booking.status === "pending" || booking.status === "paid") {
    const cancelButton = el("button", {
      className: "button button-danger",
      type: "button"
    }, booking.status === "paid" ? "Cancel and refund" : "Cancel booking");
    cancelButton.addEventListener("click", async () => {
      cancelButton.disabled = true;
      status.textContent = booking.status === "paid"
        ? "Checking the refund amount..."
        : "Waiting for cancellation confirmation...";
      try {
        const refund = booking.status === "paid"
          ? await getRefundQuote(booking.reference)
          : { amountCents: 0 };
        const confirmed = window.confirm(
          `Cancel this booking? Refund amount: ${formatPriceCents(refund.amountCents)}.`
        );
        if (!confirmed) {
          status.textContent = "Cancellation not submitted.";
          cancelButton.disabled = false;
          return;
        }
        status.textContent = "Cancelling booking...";
        await cancelBooking(booking.reference);
        status.textContent = `Booking cancelled. Refund: ${formatPriceCents(refund.amountCents)}.`;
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

function updateOfferCountdowns() {
  for (const countdown of ticketList.querySelectorAll("[data-offer-expires]")) {
    const remaining = Math.max(0, Math.ceil(
      (Date.parse(countdown.dataset.offerExpires) - Date.now()) / 1000
    ));
    countdown.textContent = remaining > 0
      ? `Offer expires in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
      : "Offer expired";
    const button = countdown.closest(".ticket-card")?.querySelector("button");
    if (button && remaining === 0) {
      button.disabled = true;
    }
  }
}

async function renderOffer(offer) {
  let eventTitle = `Event ${offer.eventId}`;
  let tierName = `Tier ${offer.tierId}`;
  try {
    const event = await getEvent(offer.eventId);
    eventTitle = event.title;
    tierName = event.tiers.find((tier) => tier.id === offer.tierId)?.name ?? tierName;
  } catch (error) {
    if (error?.code !== "NOT_FOUND") {
      throw error;
    }
  }

  const card = el("article", { className: "ticket-card" }, [
    el("div", {}, [
      el("p", { className: "event-city", textContent: "Waitlist offer" }),
      el("h2", { textContent: eventTitle }),
      el("p", { textContent: `${offer.quantity} × ${tierName}` }),
      el("p", {
        className: "countdown",
        dataset: { offerExpires: offer.offerExpiresAt }
      })
    ])
  ]);
  const acceptButton = el("button", { className: "button", type: "button" }, "Accept offer");
  acceptButton.addEventListener("click", async () => {
    acceptButton.disabled = true;
    status.textContent = "Accepting waitlist offer...";
    try {
      await acceptWaitlistOffer(offer.id);
      status.textContent = "Offer accepted. Your pending booking is ready in My tickets.";
      await loadTickets();
    } catch (error) {
      status.textContent = error?.message ?? "Could not accept this offer.";
      acceptButton.disabled = false;
    }
  });
  card.appendChild(acceptButton);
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
    const [bookings, offers] = await Promise.all([
      listMyBookings(),
      listWaitlistOffers()
    ]);
    if (bookings.length === 0 && offers.length === 0) {
      status.textContent = "You do not have any bookings yet.";
      return;
    }
    const cards = await Promise.all([
      ...bookings.map(renderBooking),
      ...offers.map(renderOffer)
    ]);
    ticketList.replaceChildren(...cards);
    status.textContent = `${bookings.length} booking${bookings.length === 1 ? "" : "s"} and ${offers.length} waitlist offer${offers.length === 1 ? "" : "s"}`;
    updateOfferCountdowns();
    if (offerCountdownInterval) {
      window.clearInterval(offerCountdownInterval);
    }
    offerCountdownInterval = window.setInterval(updateOfferCountdowns, 1000);
  } catch (error) {
    status.textContent = error?.message ?? "Could not load your tickets.";
    if (error?.code === "UNAUTHENTICATED") {
      ticketList.appendChild(loginLink());
    }
  }
}

function logout() {
  const logoutButton = document.querySelector("#logout-button");
  const loginLink = document.querySelector("#login-link");
  const isLoggedIn = Boolean(getToken());

  if (loginLink) {
    loginLink.hidden = isLoggedIn;
  }

  if (!logoutButton) {
    return;
  }

  logoutButton.hidden = !isLoggedIn;
  logoutButton.addEventListener("click", () => {
    clearSession();
    window.location.href = "./login.html";
  });
}

function updateRoleLinks() {
  const user = getToken() ? getStoredUser() : null;
  const createEventLink = document.querySelector("#create-event-link");
  const staffNavLink = document.querySelector("#staff-nav-link");

  if (createEventLink) {
    createEventLink.hidden = !user || user.role !== "organizer";
  }

  if (staffNavLink) {
    staffNavLink.hidden = !user || user.role !== "staff";
  }
}

updateRoleLinks();

loadTickets();
logout();