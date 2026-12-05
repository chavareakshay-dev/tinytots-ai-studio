import { createHash, randomBytes } from "node:crypto";

/** 256 bits of entropy, URL-safe. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Tokens are stored hashed so a database leak cannot be replayed as a session.
 * SHA-256 is sufficient here because tokens are high-entropy and time-limited.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function hashIp(ip: string): string {
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}
