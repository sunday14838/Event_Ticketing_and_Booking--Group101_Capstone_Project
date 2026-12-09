import { DomainError } from "../domain/errors.js";
import { verifyToken } from "../lib/token.js";

export function requireUser(request) {
  const authorization = request?.headers?.authorization;
  const match = typeof authorization === "string"
    ? /^Bearer ([^\s]+)$/i.exec(authorization)
    : null;
  if (!match) {
    throw new DomainError("You must be logged in to perform this action.", "UNAUTHENTICATED");
  }

  const claims = verifyToken(match[1]);
  return { id: claims.sub, role: claims.role };
}

export function requireRole(user, ...roles) {
  if (!user || !roles.includes(user.role)) {
    throw new DomainError("You do not have permission to perform this action.", "FORBIDDEN");
  }
  return user;
}
