import { checkInTicket, getCurrentUser, listEvents } from "../api.js";
import { getToken, clearSession } from "../session.js";

const status = document.querySelector("#checkin-status");
const form = document.querySelector("#checkin-form");
const codeInput = document.querySelector("#ticket-code");
const eventSelect = document.querySelector("#event-id");
const submitButton = document.querySelector("#checkin-button");

async function initialize() {
  if (!getToken()) {
    status.textContent = "Log in with a staff account to check in tickets.";
    return;
  }

  try {
    const user = await getCurrentUser();
    if (user.role !== "staff") {
      status.textContent = "Only staff accounts can check in tickets.";
      return;
    }
    const events = await listEvents();
    for (const event of events) {
      eventSelect.appendChild(new Option(event.title, event.id));
    }
    form.hidden = false;
    status.textContent = "Scan or paste a ticket code to check it in.";
    codeInput.focus();
  } catch (error) {
    status.textContent = error?.message ?? "Could not verify staff access.";
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  submitButton.disabled = true;
  status.textContent = "Checking ticket...";
  try {
    const result = await checkInTicket({
      code: codeInput.value.trim(),
      eventId: eventSelect.value
    });
    status.textContent = `Ticket ${result.reference} checked in at ${result.checkedInAt}.`;
    codeInput.value = "";
    codeInput.focus();
  } catch (error) {
    status.textContent = error?.message ?? "Ticket check-in failed.";
  } finally {
    submitButton.disabled = false;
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


initialize();
logout();
