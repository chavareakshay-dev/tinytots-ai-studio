import { beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { generateToken, hashIp, hashToken } from "@/lib/auth/tokens";
import {
  completePasswordReset,
  createPasswordResetToken,
  createSessionRecord,
  deleteOtherSessions,
  deleteSessionByTokenHash,
  findActiveSession,
  findValidPasswordReset,
} from "@/lib/auth/session-store";
import { TEST_PASSWORD, createTestUser, resetDatabase } from "./helpers";

beforeEach(async () => {
  await resetDatabase();
});

describe("password hashing", () => {
  it("verifies the correct password and rejects others", async () => {
    const hash = await hashPassword(TEST_PASSWORD);
    expect(hash).not.toContain(TEST_PASSWORD);
    expect(await verifyPassword(TEST_PASSWORD, hash)).toBe(true);
    expect(await verifyPassword("wrong-password-1", hash)).toBe(false);
  });

  it("returns false for malformed hashes instead of throwing", async () => {
    expect(await verifyPassword("anything", "not-a-bcrypt-hash")).toBe(false);
  });
});

describe("tokens", () => {
  it("generates high-entropy URL-safe tokens", () => {
    const token = generateToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateToken()).not.toBe(token);
  });

  it("hashes tokens deterministically", () => {
    const token = "sample-token-value";
    expect(hashToken(token)).toBe(createHash("sha256").update(token).digest("hex"));
    expect(hashToken(token)).toHaveLength(64);
    expect(hashIp("203.0.113.4")).toHaveLength(32);
  });
});

describe("session store", () => {
  it("creates a session and resolves the user while it is valid", async () => {
    const user = await createTestUser();
    const token = generateToken();

    const session = await createSessionRecord({
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 60_000),
      userAgent: "vitest",
    });

    const found = await findActiveSession(hashToken(token));
    expect(found?.id).toBe(session.id);
    expect(found?.user.email).toBe(user.email);
    expect(found?.user.profile).not.toBeNull();

    await deleteSessionByTokenHash(hashToken(token));
    expect(await findActiveSession(hashToken(token))).toBeNull();
  });

  it("ignores expired sessions and suspended accounts", async () => {
    const user = await createTestUser();
    const token = generateToken();

    await createSessionRecord({
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() - 1_000),
    });
    expect(await findActiveSession(hashToken(token))).toBeNull();

    const activeToken = generateToken();
    await createSessionRecord({
      userId: user.id,
      tokenHash: hashToken(activeToken),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await prisma.user.update({ where: { id: user.id }, data: { status: "SUSPENDED" } });

    expect(await findActiveSession(hashToken(activeToken))).toBeNull();
  });

  it("revokes every session except the current one", async () => {
    const user = await createTestUser();
    const keep = generateToken();
    const other = generateToken();

    for (const token of [keep, other]) {
      await createSessionRecord({
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 60_000),
      });
    }

    await deleteOtherSessions(user.id, hashToken(keep));

    expect(await findActiveSession(hashToken(keep))).not.toBeNull();
    expect(await findActiveSession(hashToken(other))).toBeNull();
  });

  it("completes a password reset atomically: new hash, token used, sessions revoked", async () => {
    const user = await createTestUser();
    const sessionToken = generateToken();
    await createSessionRecord({
      userId: user.id,
      tokenHash: hashToken(sessionToken),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const resetToken = generateToken();
    await createPasswordResetToken({
      userId: user.id,
      tokenHash: hashToken(resetToken),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const record = await findValidPasswordReset(hashToken(resetToken));
    expect(record?.userId).toBe(user.id);

    const newHash = await hashPassword("brand-new-password-2");
    await completePasswordReset({
      tokenId: record!.id,
      userId: user.id,
      passwordHash: newHash,
    });

    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword("brand-new-password-2", updated.passwordHash)).toBe(true);
    expect(await findValidPasswordReset(hashToken(resetToken))).toBeNull();
    expect(await findActiveSession(hashToken(sessionToken))).toBeNull();
  });

  it("replaces previous unused reset tokens for the same user", async () => {
    const user = await createTestUser();
    const first = generateToken();
    const second = generateToken();

    await createPasswordResetToken({
      userId: user.id,
      tokenHash: hashToken(first),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await createPasswordResetToken({
      userId: user.id,
      tokenHash: hashToken(second),
      expiresAt: new Date(Date.now() + 60_000),
    });

    expect(await findValidPasswordReset(hashToken(first))).toBeNull();
    expect(await findValidPasswordReset(hashToken(second))).not.toBeNull();
  });
});
