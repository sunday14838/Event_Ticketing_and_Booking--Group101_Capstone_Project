import { DomainError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { assertTokenSecret, signToken } from "../lib/token.js";

const ALLOWED_ROLES = new Set(["attendee", "organizer", "staff"]);
const INVALID_CREDENTIALS = "Email or password is incorrect.";

function normalizeEmail(email) {
  if (typeof email !== "string") {
    throw new DomainError("A valid email address is required.", "VALIDATION");
  }

  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new DomainError("A valid email address is required.", "VALIDATION");
  }
  return normalized;
}

function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role };
}

function issueSession(user) {
  const safeUser = publicUser(user);
  return {
    user: safeUser,
    token: signToken({ sub: safeUser.id, role: safeUser.role })
  };
}

export function createAuthService(repository) {
  assertTokenSecret();

  for (const method of ["createUser", "getUserByEmail", "getUserById"]) {
    if (typeof repository?.[method] !== "function") {
      throw new TypeError(`The auth repository must implement ${method}().`);
    }
  }

  return {
    async signup(details) {
      if (!details || typeof details !== "object" || Array.isArray(details)) {
        throw new DomainError("Signup details must be an object.", "VALIDATION");
      }

      const email = normalizeEmail(details.email);
      if (typeof details.password !== "string" || details.password.length < 8) {
        throw new DomainError("Password must be at least 8 characters.", "VALIDATION");
      }

      const role = details.role ?? "attendee";
      if (!ALLOWED_ROLES.has(role)) {
        throw new DomainError("Role must be attendee, organizer, or staff.", "VALIDATION");
      }

      if (await repository.getUserByEmail(email)) {
        throw new DomainError("An account with this email already exists.", "EMAIL_TAKEN");
      }

      const user = {
        id: newId(),
        email,
        role,
        passwordHash: await hashPassword(details.password)
      };

      await repository.createUser(user);
      return issueSession(user);
    },

    async login(details) {
      if (!details || typeof details !== "object" || Array.isArray(details)) {
        throw new DomainError(INVALID_CREDENTIALS, "INVALID_CREDENTIALS");
      }

      const email = typeof details.email === "string"
        ? details.email.trim().toLowerCase()
        : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new DomainError(INVALID_CREDENTIALS, "INVALID_CREDENTIALS");
      }

      const user = await repository.getUserByEmail(email);
      if (!user || !(await verifyPassword(details.password, user.passwordHash))) {
        throw new DomainError(INVALID_CREDENTIALS, "INVALID_CREDENTIALS");
      }

      return issueSession(user);
    },

    async getCurrentUser(userId) {
      const user = await repository.getUserById(userId);
      if (!user) {
        throw new DomainError("User not found.", "UNAUTHENTICATED");
      }
      return publicUser(user);
    }
  };
}
