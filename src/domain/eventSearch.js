import { DomainError } from "./errors.js";
import { mergeSort } from "./sorting.js";

function parseIsoDate(value) {
  if (typeof value !== "string") {
    return null;
  }

  const match = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.exec(value);

  if (!match || !Number.isFinite(Date.parse(value))) {
    return null;
  }

  const [year, month, day] = match[1].split("-").map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));

  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    return null;
  }

  return Date.parse(value);
}

function requireValidFilterDate(value, label) {
  if (value !== undefined && parseIsoDate(value) === null) {
    throw new DomainError(`${label} must be a valid ISO date.`, "VALIDATION");
  }
}

function dateOnlyKey(value) {
  return typeof value === "string" ? value.slice(0, 10) : "";
}

function getTierPrices(event) {
  if (!Array.isArray(event.tiers)) {
    return [];
  }

  return event.tiers
    .map((tier) => tier.priceCents ?? tier.priceKobo)
    .filter((price) => Number.isSafeInteger(price) && price >= 0);
}

function cheapestPrice(event) {
  const prices = getTierPrices(event);
  return prices.length === 0
    ? null
    : prices.reduce((cheapest, price) => Math.min(cheapest, price));
}

function availableSeats(event) {
  if (!Array.isArray(event.tiers)) {
    return 0;
  }

  return event.tiers.reduce((total, tier) => {
    const seats = tier.available ?? tier.seatsLeft ?? 0;
    return total + (Number.isFinite(seats) ? seats : 0);
  }, 0);
}

function compareText(left, right) {
  const leftText = String(left ?? "").toLowerCase();
  const rightText = String(right ?? "").toLowerCase();
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}

function compareByTitleAndId(left, right) {
  return (
    compareText(left.title ?? left.name, right.title ?? right.name) ||
    compareText(left.id, right.id)
  );
}

export function filterEvents(summaries, criteria = {}) {
  if (!Array.isArray(summaries)) {
    throw new DomainError("Event summaries must be an array.", "VALIDATION");
  }

  if (!criteria || typeof criteria !== "object" || Array.isArray(criteria)) {
    throw new DomainError("Event search criteria must be an object.", "VALIDATION");
  }

  const { q, city, from, to, maxPriceCents, onlyAvailable } = criteria;
  requireValidFilterDate(from, "from");
  requireValidFilterDate(to, "to");

  if (
    maxPriceCents !== undefined &&
    (!Number.isSafeInteger(maxPriceCents) || maxPriceCents < 0)
  ) {
    throw new DomainError(
      "maxPriceCents must be a non-negative whole number.",
      "VALIDATION"
    );
  }

  if (onlyAvailable !== undefined && typeof onlyAvailable !== "boolean") {
    throw new DomainError("onlyAvailable must be a boolean.", "VALIDATION");
  }

  const query = q === undefined ? null : String(q).toLowerCase();
  const requestedCity = city === undefined
    ? null
    : String(city).toLowerCase();
  const fromTime = from === undefined ? null : parseIsoDate(from);
  const toTime = to === undefined ? null : parseIsoDate(to);
  const fromIsDateOnly = from !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(from);
  const toIsDateOnly = to !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(to);

  return Array.from(summaries).filter((event) => {
    const title = String(event.title ?? event.name ?? "").toLowerCase();
    const venue = String(event.venue ?? "").toLowerCase();

    if (query !== null && !title.includes(query) && !venue.includes(query)) {
      return false;
    }

    if (
      requestedCity !== null &&
      String(event.city ?? "").toLowerCase() !== requestedCity
    ) {
      return false;
    }

    if (fromTime !== null || toTime !== null) {
      const eventTime = parseIsoDate(event.date);
      const eventDate = dateOnlyKey(event.date);

      if (
        eventTime === null ||
        (fromTime !== null && (
          fromIsDateOnly ? eventDate < from : eventTime < fromTime
        )) ||
        (toTime !== null && (
          toIsDateOnly ? eventDate > to : eventTime > toTime
        ))
      ) {
        return false;
      }
    }

    if (maxPriceCents !== undefined) {
      const price = cheapestPrice(event);

      if (price === null || price > maxPriceCents) {
        return false;
      }
    }

    if (onlyAvailable === true && availableSeats(event) <= 0) {
      return false;
    }

    return true;
  });
}

export function sortEvents(summaries, sortBy) {
  if (!Array.isArray(summaries)) {
    throw new DomainError("Event summaries must be an array.", "VALIDATION");
  }

  if (!["date", "price", "availability"].includes(sortBy)) {
    throw new DomainError("Unknown event sort option.", "VALIDATION");
  }

  const compare = (left, right) => {
    let order = 0;

    if (sortBy === "date") {
      const leftDate = parseIsoDate(left.date) === null
        ? null
        : dateOnlyKey(left.date);
      const rightDate = parseIsoDate(right.date) === null
        ? null
        : dateOnlyKey(right.date);
      order = leftDate === null
        ? (rightDate === null ? 0 : 1)
        : rightDate === null
          ? -1
          : leftDate < rightDate ? -1 : leftDate > rightDate ? 1 : 0;
    } else if (sortBy === "price") {
      const leftPrice = cheapestPrice(left) ?? Infinity;
      const rightPrice = cheapestPrice(right) ?? Infinity;
      order = leftPrice - rightPrice;
    } else {
      order = availableSeats(right) - availableSeats(left);
    }

    return order || compareByTitleAndId(left, right);
  };

  return mergeSort(summaries, compare);
}

export function searchEvents(summaries, criteria, sortBy) {
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
