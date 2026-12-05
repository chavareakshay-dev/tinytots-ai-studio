"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@tinytots/shared";
import { fieldErrorsFrom, updateUserPlanSchema } from "@tinytots/validation";
import { requireUser } from "@/lib/auth/authorization";
import { consumeRateLimit } from "@/lib/rate-limit";
import { subscribeToPlan, cancelUserSubscription } from "./service";
import { recordAudit, type AuditTargetType } from "@/features/audit/service";

export type BillingActionState = ActionState & {
  plan?: string;
};

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function writeAudit(
  userId: string | null,
  action: "BILLING_PLAN_UPDATE" | "BILLING_SUBSCRIPTION_CANCELED",
  targetType: AuditTargetType,
  targetId: string,
  metadataJson?: string,
): Promise<void> {
  await recordAudit({ userId, action, targetType, targetId, metadataJson });
}

export async function subscribeAction(
  _previous: BillingActionState | null,
  formData: FormData,
): Promise<BillingActionState> {
  const user = await requireUser();
  const limit = await consumeRateLimit("billing", `billing:${user.id}`);
  if (!limit.allowed) {
    return { ok: false, message: "Too many billing requests. Please try again later." };
  }

  const plan = field(formData, "plan");
  const parsed = updateUserPlanSchema.safeParse({ userId: user.id, plan });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const { plan: targetPlan, status } = await subscribeToPlan(user.id, parsed.data.plan);
    await writeAudit(user.id, "BILLING_PLAN_UPDATE", "USER", user.id, JSON.stringify({ plan: targetPlan, status }));

    revalidatePath("/dashboard/billing");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/settings");

    return {
      ok: true,
      message: `You are now on the ${targetPlan} plan. Quotas refreshed immediately.`,
      plan: targetPlan,
    };
  } catch (error) {
    console.error("[billing] subscribe failed", error);
    return { ok: false, message: "Could not update your plan. Please try again." };
  }
}

export async function cancelSubscriptionAction(
  _previous: BillingActionState | null,
  _formData: FormData,
): Promise<BillingActionState> {
  const user = await requireUser();

  let subscriptionId: string;
  try {
    const subscription = await cancelUserSubscription(user.id);
    subscriptionId = subscription.id;
  } catch (error) {
    console.error("[billing] cancellation failed", error);
    return { ok: false, message: "Could not cancel your plan. Please try again." };
  }

  await writeAudit(user.id, "BILLING_SUBSCRIPTION_CANCELED", "SUBSCRIPTION", subscriptionId, undefined);

  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard");

  return { ok: true, message: "Your subscription was cancelled. The Free plan is now active." };
}
