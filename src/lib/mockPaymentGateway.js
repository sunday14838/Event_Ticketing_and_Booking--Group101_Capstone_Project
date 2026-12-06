import { randomUUID } from "node:crypto";

export async function charge({ decline = false } = {}) {
  if (decline) {
    return { success: false };
  }

  return {
    success: true,
    transactionId: randomUUID()
  };
}

export async function refund({ amountCents }) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new TypeError("Refund amount must be a non-negative whole number of cents.");
  }

  return {
    success: true,
    refundId: randomUUID(),
    amountCents
  };
}
