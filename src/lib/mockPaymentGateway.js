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
