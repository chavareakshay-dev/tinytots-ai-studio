"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@tinytots/shared";
import {
  changePasswordSchema,
  fieldErrorsFrom,
  updateProfileSchema,
} from "@tinytots/validation";
import { requireUser } from "@/lib/auth/authorization";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { currentSessionTokenHash } from "@/lib/auth/session";
import { deleteOtherSessions } from "@/lib/auth/session-store";
import { prisma } from "@/lib/db";
import { consumeRateLimit, formatRetryAfter } from "@/lib/rate-limit";

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function updateProfileAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();

  const parsed = updateProfileSchema.safeParse({
    name: field(formData, "name"),
    bio: field(formData, "bio"),
    timezone: field(formData, "timezone") || "UTC",
    locale: field(formData, "locale") || "en",
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { name: parsed.data.name },
    }),
    prisma.profile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        bio: parsed.data.bio ?? null,
        timezone: parsed.data.timezone,
        locale: parsed.data.locale,
      },
      update: {
        bio: parsed.data.bio ?? null,
        timezone: parsed.data.timezone,
        locale: parsed.data.locale,
      },
    }),
  ]);

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");

  return { ok: true, message: "Profile updated." };
}

export async function changePasswordAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const limit = await consumeRateLimit("sensitive", `password:${user.id}`);
  if (!limit.allowed) {
    return {
      ok: false,
      message: `Too many attempts. Try again in ${formatRetryAfter(limit.retryAfterMs)}.`,
    };
  }

  const parsed = changePasswordSchema.safeParse({
    currentPassword: field(formData, "currentPassword"),
    password: field(formData, "password"),
    confirmPassword: field(formData, "confirmPassword"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const record = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });

  if (!record) {
    return { ok: false, message: "Account not found." };
  }

  const valid = await verifyPassword(parsed.data.currentPassword, record.passwordHash);
  if (!valid) {
    return {
      ok: false,
      fieldErrors: { currentPassword: "Current password is incorrect." },
    };
  }

  const passwordHash = await hashPassword(parsed.data.password);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });

  const keep = await currentSessionTokenHash();
  if (keep) {
    await deleteOtherSessions(user.id, keep);
  }

  return { ok: true, message: "Password updated. Other sessions were signed out." };
}

export async function signOutOtherSessionsAction(
  _previous: ActionState | null,
  _formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const keep = await currentSessionTokenHash();

  if (!keep) {
    return { ok: false, message: "Your session could not be verified." };
  }

  await deleteOtherSessions(user.id, keep);
  return { ok: true, message: "All other sessions have been signed out." };
}
