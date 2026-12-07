import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError } from "../domain/errors.js";

const REFERENCE_PATTERN = /^[A-Z0-9]{8}$/;

function getSecret(secret) {
  const value = secret ?? process.env.TICKET_TOKEN_SECRET;
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("TICKET_TOKEN_SECRET must be set to sign or verify ticket codes.");
  }
  if (value === process.env.JWT_SECRET) {
    throw new Error("TICKET_TOKEN_SECRET must differ from JWT_SECRET.");
  }
  return value;
}

function invalidTicket() {
  return new DomainError("Ticket code is invalid.", "INVALID");
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function assertTicketTokenSecret() {
  getSecret();
}

export function signTicketToken(reference, {
  issuedAt = Math.floor(Date.now() / 1000),
  secret
} = {}) {
  if (typeof reference !== "string" || !REFERENCE_PATTERN.test(reference)) {
    throw new TypeError("A valid booking reference is required.");
  }
  if (!Number.isSafeInteger(issuedAt) || issuedAt < 0) {
    throw new TypeError("Ticket issued-at time must be a non-negative whole number.");
  }

  const payload = encodeJson({ reference, iat: issuedAt });
  const signature = createHmac("sha256", getSecret(secret))
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyTicketToken(token, { secret } = {}) {
  if (typeof token !== "string") {
    throw invalidTicket();
  }

  const parts = token.split(".");
  if (parts.length !== 2 || parts.some((part) => part.length === 0)) {
    throw invalidTicket();
  }

  let payload;
  let suppliedSignature;
  try {
    payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    suppliedSignature = Buffer.from(parts[1], "base64url");
  } catch {
    throw invalidTicket();
  }

  const expectedSignature = createHmac("sha256", getSecret(secret))
    .update(parts[0])
    .digest();
  const signatureHasValidLength = suppliedSignature.length === expectedSignature.length;
  const comparableSignature = Buffer.alloc(expectedSignature.length);
  if (signatureHasValidLength) {
    suppliedSignature.copy(comparableSignature);
  }
  const signatureMatches = timingSafeEqual(expectedSignature, comparableSignature);
  if (!signatureHasValidLength || !signatureMatches) {
    throw invalidTicket();
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    Object.keys(payload).length !== 2 ||
    typeof payload.reference !== "string" ||
    !REFERENCE_PATTERN.test(payload.reference) ||
    !Number.isSafeInteger(payload.iat) ||
    payload.iat < 0
  ) {
    throw invalidTicket();
  }

  return payload;
}
