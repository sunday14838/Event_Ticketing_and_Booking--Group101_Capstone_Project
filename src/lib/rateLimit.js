import { DomainError } from "../domain/errors.js";

export function createRateLimiter({ limit, windowMs, clock = Date.now } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new TypeError("Rate limit must be a positive whole number.");
  }
  if (!Number.isSafeInteger(windowMs) || windowMs < 1) {
    throw new TypeError("Rate-limit window must be a positive whole number of milliseconds.");
  }
  if (typeof clock !== "function") {
    throw new TypeError("Rate-limit clock must be a function.");
  }

  const clients = new Map();

  return {
    consume(key) {
      if (typeof key !== "string" || key.length === 0) {
        throw new TypeError("A client key is required for rate limiting.");
      }

      const now = clock();
      for (const [clientKey, entry] of clients) {
        if (entry.resetAt <= now) {
          clients.delete(clientKey);
        }
      }

      let entry = clients.get(key);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        clients.set(key, entry);
      }
      if (entry.count >= limit) {
        throw new DomainError("Too many attempts. Please try again later.", "RATE_LIMITED");
      }
      entry.count++;
    }
  };
}
