"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@tinytots/shared";
import { fieldErrorsFrom, updateUserAccessSchema } from "@tinytots/validation";
import { requireAdmin } from "@/lib/auth/authorization";
import { deleteAllSessions } from "@/lib/auth/session-store";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/features/audit/service";
import { subscribeToPlan } from "@/features/billing/service";

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function updateUserAccessAction(
  _previous: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();

  const parsed = updateUserAccessSchema.safeParse({
    userId: field(formData, "userId"),
    role: field(formData, "role"),
    status: field(formData, "status"),
    plan: field(formData, "plan") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const target = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
  if (!target) {
    return { ok: false, message: "User not found." };
  }

  if (
    target.id === admin.id &&
    (target.role !== parsed.data.role || target.status !== parsed.data.status)
  ) {
    return { ok: false, message: "You cannot change your own role or account status." };
  }

  await prisma.user.update({
    where: { id: target.id },
    data: { role: parsed.data.role, status: parsed.data.status },
  });

  if (parsed.data.plan) {
    const subscription = await subscribeToPlan(target.id, parsed.data.plan);
    await recordAudit({
      userId: admin.id,
      action: "BILLING_PLAN_UPDATE",
      targetType: "USER",
      targetId: target.id,
      metadataJson: JSON.stringify({ fromPlan: target.plan, toPlan: parsed.data.plan, status: subscription.status }),
    });
  }

  if (parsed.data.status === "SUSPENDED") {
    await deleteAllSessions(target.id);
  }

  await recordAudit({
    userId: admin.id,
    action: "ADMIN_ACCESS_UPDATE",
    targetType: "USER",
    targetId: target.id,
    metadataJson: JSON.stringify({
      fromRole: target.role,
      fromStatus: target.status,
      toRole: parsed.data.role,
      toStatus: parsed.data.status,
    }),
  });

  revalidatePath("/dashboard/admin");
  revalidatePath("/dashboard");

  return { ok: true, message: `Access updated for ${target.name}.` };
}
