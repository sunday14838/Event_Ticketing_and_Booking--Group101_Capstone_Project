import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError } from "../domain/errors.js";

const TOKEN_LIFETIME_SECONDS = 60 * 60;
const TOKEN_ALGORITHM = "HS256";

function getSecret(secret) {
  const value = secret ?? process.env.JWT_SECRET;
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("JWT_SECRET must be set to sign or verify tokens.");
  }
  return value;
}

export function assertTokenSecret() {
  getSecret();
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function unauthorized() {
  return new DomainError("A valid bearer token is required.", "UNAUTHENTICATED");
}

export function signToken(claims, {
  expiresInSeconds = TOKEN_LIFETIME_SECONDS,
  secret
} = {}) {
  if (!claims || typeof claims !== "object" || Array.isArray(claims)) {
    throw new TypeError("Token claims must be an object.");
  }
  if (!Number.isSafeInteger(expiresInSeconds)) {
    throw new TypeError("Token expiration must be a whole number of seconds.");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: TOKEN_ALGORITHM, typ: "JWT" });
  const payload = encodeJson({
    ...claims,
    iat: now,
    exp: now + expiresInSeconds
  });
  const signingInput = `${header}.${payload}`;
  const signature = createHmac("sha256", getSecret(secret))
    .update(signingInput)
    .digest("base64url");

  return `${signingInput}.${signature}`;
}

export function verifyToken(token, { secret } = {}) {
  if (typeof token !== "string") {
    throw unauthorized();
  }

  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    throw unauthorized();
  }

  let header;
  let payload;
  let suppliedSignature;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    suppliedSignature = Buffer.from(parts[2], "base64url");
  } catch {
    throw unauthorized();
  }

  if (!header || header.alg !== TOKEN_ALGORITHM) {
    throw unauthorized();
  }

  const expectedSignature = createHmac("sha256", getSecret(secret))
    .update(`${parts[0]}.${parts[1]}`)
    .digest();
  const signatureHasValidLength = suppliedSignature.length === expectedSignature.length;
  const comparableSignature = Buffer.alloc(expectedSignature.length);
  if (signatureHasValidLength) {
    suppliedSignature.copy(comparableSignature);
  }
  const signatureMatches = timingSafeEqual(expectedSignature, comparableSignature);
  if (!signatureHasValidLength || !signatureMatches) {
    throw unauthorized();
  }

  const now = Math.floor(Date.now() / 1000);
  if (
    !payload ||
    typeof payload !== "object" ||
    typeof payload.sub !== "string" ||
    !["attendee", "organizer", "staff"].includes(payload.role) ||
    !Number.isSafeInteger(payload.exp) ||
    payload.exp <= now
  ) {
    throw unauthorized();
  }

  return payload;
}
