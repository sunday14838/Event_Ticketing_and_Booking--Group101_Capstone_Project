import { login, signup } from "../api.js";
import { saveSession } from "../session.js";

const status = document.querySelector("#auth-status");
const loginForm = document.querySelector("#login-form");
const signupForm = document.querySelector("#signup-form");

function nextPage() {
  const requested = new URLSearchParams(window.location.search).get("next");
  if (requested && requested.startsWith("./") && !requested.startsWith("//")) {
    return requested;
  }
  return "./index.html";
}

function setBusy(form, busy) {
  for (const control of form.querySelectorAll("button, input, select")) {
    control.disabled = busy;
  }
}

async function submitAuth(form, action, label) {
  status.textContent = `${label}...`;
  const formData = new FormData(form);
  const details = Object.fromEntries(formData.entries());
  setBusy(form, true);
  try {
    const session = await action(details);
    saveSession(session);
    status.textContent = "Signed in. Redirecting...";
    window.location.assign(nextPage());
  } catch (error) {
    status.textContent = error?.message ?? `${label} failed. Please try again.`;
  } finally {
    setBusy(form, false);
  }
}

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitAuth(loginForm, login, "Logging in");
});

signupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitAuth(signupForm, signup, "Creating account");
});
