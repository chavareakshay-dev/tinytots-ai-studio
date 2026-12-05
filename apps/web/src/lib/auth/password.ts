import bcrypt from "bcryptjs";

function rounds(): number {
  const parsed = Number(process.env.AUTH_PASSWORD_ROUNDS ?? 12);
  if (!Number.isFinite(parsed)) return 12;
  return Math.min(Math.max(Math.trunc(parsed), 10), 14);
}

export function hashPassword(password: string, cost = rounds()): Promise<string> {
  return bcrypt.hash(password, cost);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

let dummyHashPromise: Promise<string> | null = null;

/**
 * Used when an email does not exist so login timing is similar for unknown
 * and known accounts.
 */
export function getDummyHash(): Promise<string> {
  dummyHashPromise ??= bcrypt.hash("tinytots-timing-equalizer-not-a-password", 12);
  return dummyHashPromise;
}
