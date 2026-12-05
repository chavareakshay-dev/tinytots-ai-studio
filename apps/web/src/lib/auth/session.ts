import { cookies } from "next/headers";
import { cache } from "react";
import { SESSION_COOKIE_NAME, type SessionUser } from "@tinytots/shared";
import { getEnv } from "@/lib/env";
import {
  createSessionRecord,
  deleteSessionByTokenHash,
  findActiveSession,
  touchSession,
} from "./session-store";
import { generateToken, hashIp, hashToken } from "./tokens";

const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: getEnv().isProduction,
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
}

export async function createUserSession(
  userId: string,
  meta: { userAgent?: string | null; ip?: string | null } = {},
): Promise<void> {
  const env = getEnv();
  const token = generateToken();
  const expiresAt = new Date(Date.now() + env.AUTH_SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await createSessionRecord({
    userId,
    tokenHash: hashToken(token),
    expiresAt,
    userAgent: meta.userAgent ?? null,
    ipHash: meta.ip ? hashIp(meta.ip) : null,
  });

  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, cookieOptions(expiresAt));
}

/**
 * Resolves the signed-in user from the session cookie. Memoized per request so
 * a layout and page do not hit the database twice.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await findActiveSession(hashToken(token));
  if (!session) return null;

  const now = Date.now();
  if (!session.lastUsedAt || now - session.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
    await touchSession(session.id, new Date(now));
  }

  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
    status: session.user.status,
    avatarUrl: session.user.profile?.avatarUrl ?? null,
  };
});

export async function destroyCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    await deleteSessionByTokenHash(hashToken(token));
  }

  store.delete(SESSION_COOKIE_NAME);
}

export async function currentSessionTokenHash(): Promise<string | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return token ? hashToken(token) : null;
}
