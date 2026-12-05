import type { Profile, Session, User } from "@tinytots/database";
import { prisma } from "@/lib/db";

export type SessionWithUser = Session & {
  user: User & { profile: Profile | null };
};

export async function createSessionRecord(input: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent?: string | null;
  ipHash?: string | null;
}): Promise<Session> {
  return prisma.session.create({
    data: {
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      userAgent: input.userAgent?.slice(0, 512) ?? null,
      ipHash: input.ipHash ?? null,
      lastUsedAt: new Date(),
    },
  });
}

export async function findActiveSession(
  tokenHash: string,
  now = new Date(),
): Promise<SessionWithUser | null> {
  return prisma.session.findFirst({
    where: {
      tokenHash,
      expiresAt: { gt: now },
      user: { status: "ACTIVE" },
    },
    include: { user: { include: { profile: true } } },
  });
}

export async function touchSession(id: string, at = new Date()): Promise<void> {
  await prisma.session.update({ where: { id }, data: { lastUsedAt: at } });
}

export async function deleteSessionByTokenHash(tokenHash: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash } });
}

export async function deleteOtherSessions(userId: string, keepTokenHash: string): Promise<void> {
  await prisma.session.deleteMany({
    where: { userId, NOT: { tokenHash: keepTokenHash } },
  });
}

export async function deleteAllSessions(userId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { userId } });
}

export async function pruneExpiredAuthRecords(now = new Date()): Promise<void> {
  await Promise.all([
    prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.passwordResetToken.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] } }),
  ]);
}

export async function findValidPasswordReset(tokenHash: string, now = new Date()) {
  return prisma.passwordResetToken.findFirst({
    where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
    include: { user: true },
  });
}

export async function createPasswordResetToken(input: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}): Promise<void> {
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: input.userId, usedAt: null } }),
    prisma.passwordResetToken.create({
      data: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
    }),
  ]);
}

/**
 * Sets a new password, marks the reset token used and revokes every session.
 * All-or-nothing so a partial failure cannot leave a stale session alive.
 */
export async function completePasswordReset(input: {
  tokenId: string;
  userId: string;
  passwordHash: string;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: input.userId },
      data: { passwordHash: input.passwordHash },
    }),
    prisma.passwordResetToken.update({
      where: { id: input.tokenId },
      data: { usedAt: now },
    }),
    prisma.session.deleteMany({ where: { userId: input.userId } }),
    prisma.passwordResetToken.deleteMany({
      where: { userId: input.userId, usedAt: null },
    }),
  ]);
}

export async function markPasswordResetUsed(tokenId: string, now = new Date()): Promise<void> {
  await prisma.passwordResetToken.update({ where: { id: tokenId }, data: { usedAt: now } });
}
