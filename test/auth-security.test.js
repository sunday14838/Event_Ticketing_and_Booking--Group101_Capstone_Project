import test from "node:test";
import assert from "node:assert/strict";

import { verifyPassword, hashPassword } from "../src/lib/password.js";
import { signToken, verifyToken } from "../src/lib/token.js";
import { createConnection } from "../src/db/connection.js";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";
import { createAuthService } from "../src/services/authService.js";

const secret = "auth-unit-test-signing-secret";
process.env.JWT_SECRET = secret;

test("passwords use distinct salted scrypt hashes and verify without storing plaintext", async () => {
  const firstHash = await hashPassword("correct-horse-42");
  const secondHash = await hashPassword("correct-horse-42");

  assert.notEqual(firstHash, secondHash);
  assert.match(firstHash, /^scrypt\$/);
  assert.notEqual(firstHash, "correct-horse-42");
  assert.equal(await verifyPassword("correct-horse-42", firstHash), true);
  assert.equal(await verifyPassword("wrong-password", firstHash), false);
  assert.equal(await verifyPassword("correct-horse-42", "not-a-hash"), false);
});

test("SQLite credentials persist only a password hash and public sessions exclude it", async () => {
  const database = createConnection(":memory:");
  try {
    const repository = createSQLiteRepository(database);
    const authService = createAuthService(repository);
    const session = await authService.signup({
      email: "private@example.com",
      password: "correct-horse-42",
      role: "attendee"
    });

    const storedUser = await repository.getUserByEmail("private@example.com");

    assert.match(storedUser.passwordHash, /^scrypt\$/);
    assert.notEqual(storedUser.passwordHash, "correct-horse-42");
    assert.equal(Object.hasOwn(session.user, "passwordHash"), false);
    assert.equal(Object.hasOwn(session.user, "password"), false);
    assert.equal((await authService.login({
      email: "private@example.com",
      password: "correct-horse-42"
    })).user.id, session.user.id);
  } finally {
    database.close();
  }
});

test("public signup cannot assign the staff role", async () => {
  const database = createConnection(":memory:");
  try {
    const repository = createSQLiteRepository(database);
    const authService = createAuthService(repository);

    await assert.rejects(authService.signup({
      email: "staff@example.com",
      password: "correct-horse-42",
      role: "staff"
    }), { code: "VALIDATION" });
  } finally {
    database.close();
  }
});

test("tokens verify signed identity, reject edited signatures and non-HS256 headers, and expire", () => {
  const token = signToken(
    { sub: "user-1", role: "attendee" },
    { secret, expiresInSeconds: 60 }
  );
  assert.deepEqual(
    { sub: verifyToken(token, { secret }).sub, role: verifyToken(token, { secret }).role },
    { sub: "user-1", role: "attendee" }
  );

  const [headerPart, payloadPart, signature] = token.split(".");
  const nonHs256Header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" }))
    .toString("base64url");
  assert.throws(
    () => verifyToken(`${nonHs256Header}.${payloadPart}.${signature}`, { secret }),
    { code: "UNAUTHENTICATED" }
  );
  assert.throws(
    () => verifyToken(`${headerPart}.${payloadPart}.${"A".repeat(signature.length)}`, { secret }),
    { code: "UNAUTHENTICATED" }
  );

  const expiredToken = signToken(
    { sub: "user-1", role: "attendee" },
    { secret, expiresInSeconds: -1 }
  );
  assert.throws(() => verifyToken(expiredToken, { secret }), {
    code: "UNAUTHENTICATED"
  });
});
