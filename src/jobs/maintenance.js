import { systemClock } from "../lib/clock.js";
import { DEFAULT_OFFER_TIME_MS } from "../services/seatService.js";

export const DEFAULT_HOLD_TIME_MS = 15 * 60 * 1000;
export const MAINTENANCE_INTERVAL_MS = 60 * 1000;

export async function runMaintenance({
  repository,
  seatService,
  clock = systemClock,
  holdTimeMs = DEFAULT_HOLD_TIME_MS
}) {
  if (!Number.isSafeInteger(holdTimeMs) || holdTimeMs <= 0) {
    throw new TypeError("Booking hold duration must be a positive whole number of milliseconds.");
  }

  const now = clock.now();
  const cutoff = new Date(now.getTime() - holdTimeMs).toISOString();
  const expiredBookings = await repository.listExpiredPendingBookings(cutoff);
  const cancelledBookings = [];

  for (const booking of expiredBookings) {
    const cancelled = await repository.transitionBooking(
      booking.reference,
      "pending",
      { status: "cancelled", expiredAt: now.toISOString() }
    );
    if (!cancelled) {
      continue;
    }

    await seatService.releaseSeats(booking.tierId, booking.quantity);
    cancelledBookings.push(cancelled);
  }

  const expiredOffers = await repository.listExpiredWaitlistOffers(now.toISOString());
  const passedOffers = [];
  for (const offer of expiredOffers) {
    if (await seatService.expireOffer(offer.id)) {
      passedOffers.push(offer);
    }
  }

  return { cancelledBookings, expiredOffers: passedOffers };
}

export function startMaintenance({
  repository,
  seatService,
  clock = systemClock,
  holdTimeMs = DEFAULT_HOLD_TIME_MS,
  intervalMs = MAINTENANCE_INTERVAL_MS,
  logger = console
}) {
  const run = () => runMaintenance({
    repository,
    seatService,
    clock,
    holdTimeMs
  }).catch((error) => logger.error("Maintenance job failed.", error));
  const timer = setInterval(run, intervalMs);
  timer.unref();
  run();
  return timer;
}

export { DEFAULT_OFFER_TIME_MS };
