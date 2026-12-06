function toDate(value) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Clock time must be a valid date.");
  }
  return date;
}

export function createClock(now = () => new Date()) {
  if (typeof now !== "function") {
    throw new TypeError("Clock source must be a function.");
  }

  return Object.freeze({
    now: () => toDate(now())
  });
}

export const systemClock = createClock();
