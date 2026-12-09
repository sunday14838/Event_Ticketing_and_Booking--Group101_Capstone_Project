import {
  acceptWaitlistOffer,
  createBooking,
  getEvent,
  joinWaitlist,
  listWaitlistOffers,
  pay
} from "../api.js";
import { el, formatPriceCents } from "../ui.js";
import { getToken, clearSession } from "../session.js";

const eventStatus = document.querySelector("#event-status");
const eventDetails = document.querySelector("#event-details");
const ticketSection = document.querySelector("#ticket-section");
const tierList = document.querySelector("#tier-list");
const bookingForm = document.querySelector("#booking-form");
const quantityInput = document.querySelector("#quantity");
const decreaseButton = document.querySelector("#decrease-quantity");
const increaseButton = document.querySelector("#increase-quantity");
const bookingTotal = document.querySelector("#booking-total");
const checkout = document.querySelector("#checkout");
const holdCountdown = document.querySelector("#hold-countdown");
const checkoutSummary = document.querySelector("#checkout-summary");
const paymentError = document.querySelector("#payment-error");
const paymentForm = document.querySelector("#payment-form");
const paymentSuccess = document.querySelector("#payment-success");
const payButton = document.querySelector("#pay-button");
const offersSection = document.querySelector("#offers-section");
const offersList = document.querySelector("#offers-list");

let currentEvent = null;
let selectedTier = null;
let currentBooking = null;
let holdInterval = null;
let offerInterval = null;

function formatDate(dateString) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "full",
    timeStyle: "short"
  }).format(new Date(dateString));
}

function setQuantity(nextValue) {
  const maximum = selectedTier ? Math.min(10, selectedTier.available) : 10;
  const safeValue = Math.min(maximum, Math.max(1, Number(nextValue) || 1));
  quantityInput.value = String(safeValue);
  quantityInput.max = String(maximum);
  decreaseButton.disabled = safeValue <= 1;
  increaseButton.disabled = safeValue >= maximum;
  updateTotal();
}

function updateTotal() {
  if (!selectedTier) {
    bookingTotal.textContent = "";
    return;
  }
  const quantity = Number(quantityInput.value) || 1;
  bookingTotal.textContent = `Total: ${formatPriceCents(selectedTier.priceCents * quantity)}`;
}

function chooseTier(tier) {
  selectedTier = tier;
  bookingForm.hidden = false;
  setQuantity(1);

  for (const button of tierList.querySelectorAll("[data-tier-id]")) {
    button.classList.toggle("selected", button.dataset.tierId === tier.id);
  }
  updateTotal();
}

function createTierCard(tier) {
  const soldOut = tier.available <= 0;
  const button = el("button", {
    type: "button",
    className: "tier-button",
    dataset: { tierId: tier.id }
  }, soldOut ? "Join waitlist" : "Choose tier");

  if (soldOut) {
    button.addEventListener("click", async () => {
      button.disabled = true;
      eventStatus.textContent = "Joining the waitlist...";
      try {
        await joinWaitlist({
          eventId: currentEvent.id,
          tierId: tier.id,
          quantity: 1
        });
        eventStatus.textContent = "You joined the waitlist. We will show any offer here and in My tickets.";
        await loadOffers();
      } catch (error) {
        eventStatus.textContent = error?.message ?? "Could not join this waitlist.";
        if (error?.code === "UNAUTHENTICATED") {
          const loginLink = el("a", {
            href: `./login.html?next=${encodeURIComponent(`./event.html?id=${currentEvent.id}`)}`
          }, "Log in");
          eventStatus.append(" ", loginLink);
        }
      } finally {
        button.disabled = false;
      }
    });
  } else {
    button.addEventListener("click", () => chooseTier(tier));
  }

  return el("article", { className: "tier-card" }, [
    el("div", {}, [
      el("h3", { textContent: tier.name }),
      el("p", { className: soldOut ? "sold-out" : "tier-seats",
        textContent: soldOut ? "Sold out" : `${tier.available} seats left` })
    ]),
    el("p", { className: "tier-price", textContent: formatPriceCents(tier.priceCents) }),
    button
  ]);
}

function renderEvent(event) {
  currentEvent = event;
  eventStatus.textContent = "";
  eventDetails.replaceChildren(
    el("p", { className: "event-city", textContent: event.city }),
    el("h1", { textContent: event.title }),
    el("p", { className: "event-venue", textContent: event.venue }),
    el("p", { className: "event-date", textContent: formatDate(event.date) })
  );
  tierList.replaceChildren(...event.tiers.map(createTierCard));
  ticketSection.hidden = false;
  loadOffers();
}

function updateOfferCountdowns() {
  for (const countdown of offersList.querySelectorAll("[data-expires]")) {
    const remaining = Math.max(0, Math.ceil(
      (Date.parse(countdown.dataset.expires) - Date.now()) / 1000
    ));
    countdown.textContent = remaining > 0
      ? `Offer expires in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
      : "Offer expired. Refresh My tickets for an update.";
  }
}

async function loadOffers() {
  if (!getToken() || !currentEvent) {
    return;
  }
  try {
    const offers = await listWaitlistOffers();
    const eventOffers = offers.filter((offer) => offer.eventId === currentEvent.id);
    offersSection.hidden = eventOffers.length === 0;
    offersList.replaceChildren(...eventOffers.map((offer) => {
      const card = el("article", { className: "ticket-card" }, [
        el("div", {}, [
          el("h3", { textContent: `${offer.quantity} ticket offer` }),
          el("p", {
            className: "countdown",
            dataset: { expires: offer.offerExpiresAt }
          })
        ])
      ]);
      const acceptButton = el("button", { className: "button", type: "button" }, "Accept offer");
      acceptButton.addEventListener("click", async () => {
        acceptButton.disabled = true;
        try {
          currentBooking = await acceptWaitlistOffer(offer.id);
          selectedTier = currentEvent.tiers.find((tier) => tier.id === currentBooking.tierId);
          showCheckout();
          await loadOffers();
        } catch (error) {
          eventStatus.textContent = error?.message ?? "Could not accept this offer.";
          acceptButton.disabled = false;
        }
      });
      card.appendChild(acceptButton);
      return card;
    }));
    updateOfferCountdowns();
    if (offerInterval) {
      window.clearInterval(offerInterval);
    }
    offerInterval = window.setInterval(updateOfferCountdowns, 1000);
  } catch (error) {
    eventStatus.textContent = error?.message ?? "Could not load waitlist offers.";
  }
}

async function loadEvent() {
  const eventId = new URLSearchParams(window.location.search).get("id");
  if (!eventId) {
    eventStatus.textContent = "This event link is missing an event id.";
    return;
  }

  eventStatus.textContent = "Loading event...";
  try {
    renderEvent(await getEvent(eventId));
  } catch (error) {
    eventStatus.textContent = error?.error?.message ?? "Could not load this event.";
  }
}

decreaseButton.addEventListener("click", () => setQuantity(Number(quantityInput.value) - 1));
increaseButton.addEventListener("click", () => setQuantity(Number(quantityInput.value) + 1));
quantityInput.addEventListener("change", () => setQuantity(quantityInput.value));
quantityInput.addEventListener("input", () => {
  const maximum = selectedTier ? Math.min(10, selectedTier.available) : 10;
  if (Number(quantityInput.value) > maximum) {
    setQuantity(maximum);
  }
});

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!selectedTier) {
    return;
  }
  const quantity = Number(quantityInput.value);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10 || quantity > selectedTier.available) {
    eventStatus.textContent = "Choose a valid quantity within the seats left.";
    return;
  }

  const bookButton = document.querySelector("#book-button");
  bookButton.disabled = true;
  eventStatus.textContent = "";

  try {
    currentBooking = await createBooking({
      eventId: currentEvent.id,
      tierId: selectedTier.id,
      quantity
    });
    showCheckout();
  } catch (error) {
    eventStatus.textContent = error?.error?.message ?? "Could not reserve tickets.";
  } finally {
    bookButton.disabled = false;
  }
});

function showCheckout() {
  checkout.hidden = false;
  paymentSuccess.hidden = true;
  paymentError.hidden = true;
  payButton.disabled = false;
  checkoutSummary.replaceChildren(
    el("p", { textContent: `${currentBooking.quantity} × ${selectedTier.name}` }),
    el("p", { className: "booking-total", textContent: `Amount due: ${formatPriceCents(currentBooking.totalPriceCents)}` }),
    el("p", { textContent: `Booking reference: ${currentBooking.reference}` })
  );

  const expiresAt = currentBooking.createdAt
    ? Date.parse(currentBooking.createdAt) + (15 * 60 * 1000)
    : Date.now() + (15 * 60 * 1000);
  if (holdInterval) {
    window.clearInterval(holdInterval);
  }

  function updateCountdown() {
    const remainingSeconds = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
    const minutes = Math.floor(remainingSeconds / 60);
    const seconds = remainingSeconds % 60;
    holdCountdown.textContent = `Seats held for ${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    if (remainingSeconds === 0) {
      window.clearInterval(holdInterval);
      holdCountdown.textContent = "Seat hold has expired.";
      payButton.disabled = true;
    }
  }

  updateCountdown();
  holdInterval = window.setInterval(updateCountdown, 1000);
  checkout.scrollIntoView({ behavior: "smooth", block: "start" });
}

paymentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentBooking) {
    return;
  }

  payButton.disabled = true;
  paymentError.hidden = true;
  paymentSuccess.hidden = true;

  try {
    const cardNumber = document.querySelector("#card-number").value.replace(/\s/g, "");
    const paidBooking = await pay(currentBooking.reference, {
      decline: document.querySelector("#decline-payment").checked ||
        cardNumber.endsWith("0002")
    });
    currentBooking = paidBooking;
    paymentSuccess.hidden = false;
    paymentSuccess.textContent = `Payment successful. Reference: ${paidBooking.reference}`;
    paymentError.hidden = true;
    if (holdInterval) {
      window.clearInterval(holdInterval);
    }
  } catch (error) {
    paymentError.hidden = false;
    paymentError.textContent = error?.error?.message ?? "Payment could not be completed.";
  } finally {
    if (currentBooking?.status !== "paid") {
      payButton.disabled = false;
    }
  }
});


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


loadEvent();
logout();