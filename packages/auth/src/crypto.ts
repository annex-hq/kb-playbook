import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";

/** argon2id, OWASP minimum parameters (19 MiB, 2 passes, 1 lane). The library's default algorithm is argon2id. */
const argon2Options = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, argon2Options);
}

/** False for a wrong password and for a stored hash that cannot be read. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/** A hash no password matches: verifying against it costs the same as a real one. */
export const unknownLoginHash = await hashPassword(randomBytes(16).toString("hex"));

/** An opaque random token, 32 bytes as base64url. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** The only form of a session token that is stored: SHA-256 as lowercase hex. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Constant-time equality that does not depend on the lengths: both sides are hashed first. */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(
    createHash("sha256").update(a).digest(),
    createHash("sha256").update(b).digest(),
  );
}

export const API_TOKEN_PREFIX = "kb_";
/** `kb_` followed by 32 random bytes as base64url (43 characters). */
export const API_TOKEN_PATTERN = /^kb_[A-Za-z0-9_-]{43}$/;

/** A personal API token: a recognisable prefix and 32 random bytes. */
export function newApiToken(): string {
  return `${API_TOKEN_PREFIX}${newToken()}`;
}
