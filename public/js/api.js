import { getToken } from "./session.js";

const API_BASE = "/api";

async function apiRequest(path, { method = "GET", body } = {}) {
  const headers = {};
  const token = getToken();
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    const error = new Error("Could not reach the server. Please try again.");
    error.code = "NETWORK_ERROR";
    throw error;
  }

  const payload = await response.json();
  if (!response.ok) {
    const details = payload?.error ?? { code: "REQUEST_FAILED", message: "The request failed." };
    const error = new Error(details.message);
    error.code = details.code;
    error.error = details;
    throw error;
  }
  return payload;
}

export function signup(details) {
  return apiRequest("/auth/signup", { method: "POST", body: details });
}

export function login(details) {
  return apiRequest("/auth/login", { method: "POST", body: details });
}

export function getCurrentUser() {
  return apiRequest("/auth/me");
}

export function listEvents(criteria = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(criteria)) {
    if (value !== undefined && value !== null && value !== "") {
      query.set(key, String(value));
    }
  }
  const suffix = query.size ? `?${query}` : "";
  return apiRequest(`/events${suffix}`);
}

export function getEvent(eventId) {
  return apiRequest(`/events/${encodeURIComponent(eventId)}`);
}

export function createBooking(details) {
  return apiRequest("/bookings", { method: "POST", body: details });
}

export function pay(reference, details = {}) {
  return apiRequest(`/bookings/${encodeURIComponent(reference)}/pay`, {
    method: "POST",
    body: details
  });
}

export function listMyBookings() {
  return apiRequest("/bookings");
}

export function getMyBooking(reference) {
  return apiRequest(`/bookings/${encodeURIComponent(reference)}`);
}

export function cancelBooking(reference) {
  return apiRequest(`/bookings/${encodeURIComponent(reference)}/cancel`, {
    method: "POST"
  });
}

export function getRefundQuote(reference) {
  return apiRequest(`/bookings/${encodeURIComponent(reference)}/refund`);
}

export function joinWaitlist(details) {
  return apiRequest("/waitlist", { method: "POST", body: details });
}

export function listWaitlistOffers() {
  return apiRequest("/waitlist/offers");
}

export function acceptWaitlistOffer(entryId) {
  return apiRequest(`/waitlist/${encodeURIComponent(entryId)}/accept`, {
    method: "POST"
  });
}

export function checkInTicket(details) {
  return apiRequest("/checkin", { method: "POST", body: details });
}

export function createEvent(details) {
  return apiRequest("/events", { method: "POST", body: details });
}

export function addTier(eventId, details) {
  return apiRequest(`/events/${encodeURIComponent(eventId)}/tiers`, {
    method: "POST",
    body: details
  });
}

export function publishEvent(eventId) {
  return apiRequest(`/events/${encodeURIComponent(eventId)}/publish`, {
    method: "POST"
  });
}

export function unpublishEvent(eventId) {
  return apiRequest(`/events/${encodeURIComponent(eventId)}/unpublish`, {
    method: "POST"
  });
}
