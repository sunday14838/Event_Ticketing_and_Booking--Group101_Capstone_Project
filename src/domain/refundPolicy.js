import { DomainError } from "./errors.js";

const DAY_MS = 24 * 60 * 60 * 1000;

function timestamp(value, label) {
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(time)) {
    throw new DomainError(`${label} must be a valid date.`, "VALIDATION");
  }
  return time;
}

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new DomainError(
      "amountCents must be a non-negative whole number.",
      "VALIDATION"
    );
  }

  const startTime = timestamp(startsAt, "startsAt");
  const nowTime = timestamp(now, "now");
  const timeUntilStart = startTime - nowTime;

  if (timeUntilStart <= 0) {
    throw new DomainError("The event has already started.", "EVENT_STARTED");
  }
  if (timeUntilStart >= 7 * DAY_MS) {
    return amountCents;
  }
  if (timeUntilStart >= 2 * DAY_MS) {
    return Math.floor(amountCents * 0.5);
  }
  return 0;
}
