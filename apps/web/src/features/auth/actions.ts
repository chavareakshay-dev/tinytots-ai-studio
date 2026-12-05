"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "@tinytots/database";
import { safeRedirectPath, type ActionState } from "@tinytots/shared";
import {
  fieldErrorsFrom,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "@tinytots/validation";
import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { sendMail } from "@/lib/mail";
import { consumeRateLimit, formatRetryAfter, getClientIp } from "@/lib/rate-limit";
import { getDummyHash, hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  completePasswordReset,
  createPasswordResetToken,
  findValidPasswordReset,
} from "@/lib/auth/session-store";
import { createUserSession, destroyCurrentSession, getCurrentUser } from "@/lib/auth/session";
import { generateToken, hashIp, hashToken } from "@/lib/auth/tokens";
import { recordAudit } from "@/features/audit/service";

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function requestMeta() {
  const headersList = await headers();
  return {
    ip: getClientIp(headersList),
    userAgent: headersList.get("user-agent"),
  };
}

/**
 * Hashes the client IP for the audit trail. Never stores the raw address, and
 * never stores credentials, tokens or email addresses.
 */
async function auditIpHash(ip: string): Promise<string> {
  return hashIp(ip);
}

export async function registerAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const { ip, userAgent } = await requestMeta();
  const limit = await consumeRateLimit("register", ip);
  if (!limit.allowed) {
    return {
      ok: false,
      message: `Too many sign-up attempts. Try again in ${formatRetryAfter(limit.retryAfterMs)}.`,
    };
  }

  const parsed = registerSchema.safeParse({
    name: field(formData, "name"),
    email: field(formData, "email"),
    password: field(formData, "password"),
    confirmPassword: field(formData, "confirmPassword"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) {
    return {
      ok: false,
      fieldErrors: { email: "An account with this email already exists." },
    };
  }

  const passwordHash = await hashPassword(parsed.data.password);

  let userId: string;
  try {
    const user = await prisma.user.create({
      data: {
        email: parsed.data.email,
        name: parsed.data.name,
        passwordHash,
        role: "USER",
        status: "ACTIVE",
        profile: { create: { timezone: "UTC", locale: "en" } },
      },
      select: { id: true },
    });
    userId = user.id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return {
        ok: false,
        fieldErrors: { email: "An account with this email already exists." },
      };
    }
    console.error("[auth] registration failed", error);
    return { ok: false, message: "We could not create your account. Please try again." };
  }

  await createUserSession(userId, { ip, userAgent });
  redirect("/dashboard");
}

export async function loginAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const { ip, userAgent } = await requestMeta();
  const limit = await consumeRateLimit("login", ip);
  if (!limit.allowed) {
    return {
      ok: false,
      message: `Too many sign-in attempts. Try again in ${formatRetryAfter(limit.retryAfterMs)}.`,
    };
  }

  const parsed = loginSchema.safeParse({
    email: field(formData, "email"),
    password: field(formData, "password"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const requestedNext = safeRedirectPath(field(formData, "next"), "/dashboard");
  const nextPath = requestedNext.startsWith("/login") || requestedNext.startsWith("/register")
    ? "/dashboard"
    : requestedNext;
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });

  // Always run a bcrypt comparison so response timing does not reveal whether
  // the address exists.
  const hash = user?.passwordHash ?? (await getDummyHash());
  const valid = await verifyPassword(parsed.data.password, hash);

  if (!user || !valid) {
    // Record the attempt without the submitted address or password: the audit
    // log must never become a credential or PII store.
    await recordAudit({
      userId: user?.id ?? null,
      action: "AUTH_LOGIN_FAILED",
      targetType: "USER",
      targetId: user?.id ?? null,
      ipHash: await auditIpHash(ip),
      metadataJson: JSON.stringify({ reason: user ? "bad_password" : "unknown_account" }),
    });
    return { ok: false, message: "Email or password is incorrect." };
  }

  if (user.status !== "ACTIVE") {
    await recordAudit({
      userId: user.id,
      action: "AUTH_LOGIN_FAILED",
      targetType: "USER",
      targetId: user.id,
      ipHash: await auditIpHash(ip),
      metadataJson: JSON.stringify({ reason: "suspended" }),
    });
    return {
      ok: false,
      message: "This account is suspended. Contact the studio administrator.",
    };
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await createUserSession(user.id, { ip, userAgent });
  await recordAudit({
    userId: user.id,
    action: "AUTH_LOGIN_SUCCESS",
    targetType: "USER",
    targetId: user.id,
    ipHash: await auditIpHash(ip),
  });
  redirect(nextPath);
}

export async function logoutAction(): Promise<void> {
  const current = await getCurrentUser();
  await destroyCurrentSession();
  await recordAudit({
    userId: current?.id ?? null,
    action: "AUTH_LOGOUT",
    targetType: "USER",
    targetId: current?.id ?? null,
  });
  redirect("/login");
}

export async function forgotPasswordAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const { ip } = await requestMeta();
  const limit = await consumeRateLimit("passwordReset", ip);
  if (!limit.allowed) {
    return {
      ok: false,
      message: `Too many reset requests. Try again in ${formatRetryAfter(limit.retryAfterMs)}.`,
    };
  }

  const parsed = forgotPasswordSchema.safeParse({ email: field(formData, "email") });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  const genericMessage =
    "If an account exists for that email, password-reset instructions have been generated.";

  if (!user) {
    // Same response shape and timing class as the success path.
    return { ok: true, message: genericMessage };
  }

  const token = generateToken();
  await createPasswordResetToken({
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });

  const env = getEnv();
  const resetUrl = `${env.APP_URL.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;

  await sendMail({
    to: user.email,
    subject: "Reset your TinyTots AI Studio password",
    text: [
      `Hello ${user.name},`,
      "",
      "Use the link below to choose a new password. It expires in 30 minutes.",
      resetUrl,
      "",
      "If you did not request this, you can ignore this message.",
    ].join("\n"),
  });

  await recordAudit({
    userId: user.id,
    action: "AUTH_PASSWORD_RESET_REQUEST",
    targetType: "USER",
    targetId: user.id,
    ipHash: await auditIpHash(ip),
  });

  return {
    ok: true,
    message: genericMessage,
    devResetUrl: env.devReturnResetLink ? resetUrl : undefined,
  };
}

export async function resetPasswordAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const { ip } = await requestMeta();
  const limit = await consumeRateLimit("passwordReset", ip);
  if (!limit.allowed) {
    return {
      ok: false,
      message: `Too many attempts. Try again in ${formatRetryAfter(limit.retryAfterMs)}.`,
    };
  }

  const parsed = resetPasswordSchema.safeParse({
    token: field(formData, "token"),
    password: field(formData, "password"),
    confirmPassword: field(formData, "confirmPassword"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const record = await findValidPasswordReset(hashToken(parsed.data.token));
  if (!record) {
    return {
      ok: false,
      message: "This reset link is invalid or has expired. Request a new one.",
    };
  }

  const passwordHash = await hashPassword(parsed.data.password);
  await completePasswordReset({
    tokenId: record.id,
    userId: record.userId,
    passwordHash,
  });

  await recordAudit({
    userId: record.userId,
    action: "AUTH_PASSWORD_RESET_COMPLETED",
    targetType: "USER",
    targetId: record.userId,
    ipHash: await auditIpHash(ip),
  });

  redirect("/login?reset=success");
}
