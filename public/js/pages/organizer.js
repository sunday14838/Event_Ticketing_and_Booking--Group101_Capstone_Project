import { addTier, createEvent, getCurrentUser, publishEvent, unpublishEvent } from "../api.js";
import { clearSession, getToken } from "../session.js";

const status = document.querySelector("#organizer-status");
const eventForm = document.querySelector("#event-form");
const tierWorkflow = document.querySelector("#tier-workflow");
const tierForm = document.querySelector("#tier-form");
const createEventButton = document.querySelector("#create-event-button");
const addTierButton = document.querySelector("#add-tier-button");
const publishButton = document.querySelector("#publish-event-button");
const unpublishButton = document.querySelector("#unpublish-event-button");
const createdEventTitle = document.querySelector("#created-event-title");

let draftEvent = null;
let tierCount = 0;

async function checkOrganizer() {
  status.textContent = "Checking account...";
  try {
    const user = await getCurrentUser();
    if (user.role !== "organizer") {
      status.textContent = "Only organizer accounts can create and publish events.";
      eventForm.hidden = true;
      return false;
    }
    status.textContent = "";
    return true;
  } catch (error) {
    status.textContent = error?.message ?? "Please log in as an organizer.";
    eventForm.hidden = true;
    return false;
  }
}

eventForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  createEventButton.disabled = true;
  status.textContent = "Creating draft event...";
  const form = new FormData(eventForm);

  try {
    draftEvent = await createEvent({
      title: form.get("title"),
      city: form.get("city"),
      venue: form.get("venue"),
      date: new Date(form.get("date")).toISOString()
    });
    createdEventTitle.textContent = draftEvent.title;
    tierWorkflow.hidden = false;
    eventForm.hidden = true;
    status.textContent = "Draft created. Add at least one ticket tier before publishing.";
  } catch (error) {
    status.textContent = error?.message ?? "Could not create this event.";
  } finally {
    createEventButton.disabled = false;
  }
});

tierForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!draftEvent) {
    return;
  }
  addTierButton.disabled = true;
  status.textContent = "Adding ticket tier...";
  const form = new FormData(tierForm);

  try {
    await addTier(draftEvent.id, {
      name: form.get("name"),
      priceCents: Number(form.get("priceCents")),
      capacity: Number(form.get("capacity"))
    });
    tierCount += 1;
    publishButton.disabled = false;
    tierForm.reset();
    status.textContent = `${tierCount} tier${tierCount === 1 ? "" : "s"} added. Add another or publish the event.`;
  } catch (error) {
    status.textContent = error?.message ?? "Could not add this ticket tier.";
  } finally {
    addTierButton.disabled = false;
  }
});

publishButton.addEventListener("click", async () => {
  if (!draftEvent || tierCount === 0) {
    return;
  }
  publishButton.disabled = true;
  status.textContent = "Publishing event...";
  try {
    const published = await publishEvent(draftEvent.id);
    status.textContent = `${published.title} is now published.`;
    tierForm.hidden = true;
    publishButton.hidden = true;
    unpublishButton.hidden = false;
    const eventLink = document.createElement("a");
    eventLink.href = `./event.html?id=${encodeURIComponent(published.id)}`;
    eventLink.textContent = "View event";
    status.append(" ", eventLink);
  } catch (error) {
    status.textContent = error?.message ?? "Could not publish this event.";
    publishButton.disabled = false;
  }
});

unpublishButton.addEventListener("click", async () => {
  if (!draftEvent) {
    return;
  }
  unpublishButton.disabled = true;
  status.textContent = "Unpublishing event...";
  try {
    const unpublished = await unpublishEvent(draftEvent.id);
    status.textContent = `${unpublished.title} is unpublished and hidden from event listings.`;
    unpublishButton.hidden = true;
    publishButton.hidden = false;
    publishButton.disabled = false;
    tierForm.hidden = false;
  } catch (error) {
    status.textContent = error?.message ?? "Could not unpublish this event.";
  } finally {
    unpublishButton.disabled = false;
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


checkOrganizer();
logout();