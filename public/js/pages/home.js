import { listEvents } from "../api.js";
import { el, formatPriceCents } from "../ui.js";
import { clearSession, getToken, getStoredUser } from "../session.js";

const filterForm = document.querySelector("#event-filters");
const citySelect = document.querySelector("#city");
const eventList = document.querySelector("#event-list");
const resultsStatus = document.querySelector("#results-status");

function formatDate(dateString) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(dateString));
}

function createEventCard(event) {
  const cheapest = event.tiers.length
    ? Math.min(...event.tiers.map((tier) => tier.priceCents))
    : null;
  const totalSeats = event.tiers.reduce((sum, tier) => sum + tier.available, 0);

  return el("article", { className: "event-card" }, [
    el("div", { className: "event-card-body" }, [
      el("p", { className: "event-city", textContent: event.city }),
      el("h3", { textContent: event.title }),
      el("p", { className: "event-venue", textContent: event.venue }),
      el("p", { className: "event-date", textContent: formatDate(event.date) }),
      el("div", { className: "event-card-footer" }, [
        el("p", { className: "event-price", textContent: cheapest === null ? "No tickets" : `From ${formatPriceCents(cheapest)}` }),
        el("p", { className: "seats", textContent: `${totalSeats} seats left` })
      ]),
      el("a", {
        className: "button button-link",
        href: `./event.html?id=${encodeURIComponent(event.id)}`
      }, "View event")
    ])
  ]);
}

async function loadEvents() {
  resultsStatus.textContent = "Loading events...";
  eventList.replaceChildren();

  const maxPriceValue = document.querySelector("#max-price").value;
  const criteria = {
    q: document.querySelector("#search").value,
    city: citySelect.value,
    maxPriceCents: maxPriceValue === "" ? undefined : Number(maxPriceValue) * 100,
    sortBy: document.querySelector("#sort").value
  };

  try {
    const events = await listEvents(criteria);
    resultsStatus.textContent = `${events.length} event${events.length === 1 ? "" : "s"} found`;
    eventList.replaceChildren(...events.map(createEventCard));
  } catch (error) {
    resultsStatus.textContent = error?.error?.message ?? "Could not load events.";
  }
}

for (const city of ["Abuja", "Enugu", "Lagos", "Port Harcourt"]) {
  citySelect.appendChild(el("option", { value: city, textContent: city }));
}

filterForm.addEventListener("submit", (event) => {
  event.preventDefault();
  loadEvents();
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

function updateRoleLinks() {
  const user = getToken() ? getStoredUser() : null;
  const createEventLink = document.querySelector("#create-event-link");

  if (createEventLink) {
    createEventLink.hidden = !user || user.role !== "organizer";
  }
}

updateRoleLinks();
loadEvents();
logout();