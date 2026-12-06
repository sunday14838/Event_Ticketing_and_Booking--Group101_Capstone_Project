import { DomainError } from "../domain/errors.js";
import { systemClock } from "../lib/clock.js";

export const DEFAULT_OFFER_TIME_MS = 15 * 60 * 1000;

export function createSeatService(repository, {
  clock = systemClock,
  offerTimeMs = DEFAULT_OFFER_TIME_MS
} = {}) {
  if (!Number.isSafeInteger(offerTimeMs) || offerTimeMs <= 0) {
    throw new TypeError("Waitlist offer duration must be a positive whole number of milliseconds.");
  }

  const offerTails = new Map();

  async function pumpWaitlist(tierId) {
    const offers = [];

    while (true) {
      const tier = await repository.getTier(tierId);
      if (!tier || tier.available <= 0) {
        return offers;
      }

      const waiting = await repository.listWaitingWaitlistEntries(tierId);
      if (waiting.length === 0 || waiting[0].quantity > tier.available) {
        return offers;
      }

      const entry = waiting[0];
      const now = clock.now();
      const offeredAt = now.toISOString();
      const offerExpiresAt = new Date(now.getTime() + offerTimeMs).toISOString();
      const offered = await repository.transitionWaitlistEntry(
        entry.id,
        "waiting",
        { status: "offered", offeredAt, offerExpiresAt }
      );
      if (!offered) {
        continue;
      }

      try {
        await repository.reserveSeats(tierId, entry.quantity);
      } catch (error) {
        await repository.transitionWaitlistEntry(entry.id, "offered", {
          status: "waiting",
          offeredAt: undefined,
          offerExpiresAt: undefined
        });
        if (error.code === "SOLD_OUT") {
          return offers;
        }
        throw error;
      }

      offers.push(offered);
    }
  }

  async function offerAvailableSeats(tierId) {
    const previous = offerTails.get(tierId) ?? Promise.resolve();
    let releaseLock;
    const current = new Promise((resolve) => {
      releaseLock = resolve;
    });
    const tail = previous.then(() => current);
    offerTails.set(tierId, tail);

    await previous;
    try {
      return await pumpWaitlist(tierId);
    } finally {
      releaseLock();
      if (offerTails.get(tierId) === tail) {
        offerTails.delete(tierId);
      }
    }
  }

  async function releaseSeats(tierId, quantity) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new DomainError("Released seat quantity must be a positive whole number.", "VALIDATION");
    }

    await repository.releaseSeats(tierId, quantity);
    return offerAvailableSeats(tierId);
  }

  async function expireOffer(entryId) {
    const entry = await repository.getWaitlistEntry(entryId);
    if (!entry || entry.status !== "offered") {
      return false;
    }
    if (Date.parse(entry.offerExpiresAt) > clock.now().getTime()) {
      return false;
    }

    const expired = await repository.transitionWaitlistEntry(entryId, "offered", {
      status: "expired"
    });
    if (!expired) {
      return false;
    }

    await releaseSeats(entry.tierId, entry.quantity);
    return true;
  }

  return {
    releaseSeats,
    offerAvailableSeats,
    expireOffer
  };
}
