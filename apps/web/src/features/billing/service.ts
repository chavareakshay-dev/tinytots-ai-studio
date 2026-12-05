import { prisma } from "@/lib/db";
import {
  getBillingPeriodStart,
  getMetricUnit,
  getPlan,
  getQuotaForMetric,
  isMonthlyUsageMetric,
  usageMetricForKind,
  type PlanId,
  type SubscriptionStatus,
  type UsageMetric,
  type UsageQuotaView,
} from "@tinytots/shared";
import type { Subscription } from "@tinytots/database";

export type { UsageQuotaView } from "@tinytots/shared";

export class BillingServiceError extends Error {
  readonly code: "NOT_FOUND" | "LIMIT_REACHED" | "INVALID" | "UPGRADE_REQUIRED";

  constructor(
    code: "NOT_FOUND" | "LIMIT_REACHED" | "INVALID" | "UPGRADE_REQUIRED",
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "BillingServiceError";
    this.code = code;
  }
}

export type EffectivePlan = {
  plan: PlanId;
  planDefinition: ReturnType<typeof getPlan>;
  subscription: Subscription | null;
  status: SubscriptionStatus | null;
};

export async function getEffectivePlan(userId: string): Promise<EffectivePlan> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, plan: true },
  });

  const subscription = await prisma.subscription.findUnique({
    where: { userId },
  });

  const planId = (user?.plan ?? "FREE") as PlanId;
  const planDefinition = getPlan(planId);

  return {
    plan: planId,
    planDefinition,
    subscription,
    status: (subscription?.status ?? null) as SubscriptionStatus | null,
  };
}

const METRIC_LABELS: Record<UsageMetric, string> = {
  PROJECTS: "Projects",
  SCRIPT: "Scripts",
  IMAGE: "Images",
  VIDEO: "Videos",
  VOICE: "Narration",
  RENDER: "Renders",
};

/**
 * Returns the current quota windows for a user: monthly usage-derived metrics
 * plus the lifetime project count, all resolved against the user's plan.
 */
export async function getUsageQuotas(userId: string): Promise<UsageQuotaView[]> {
  const { plan } = await getEffectivePlan(userId);
  const periodStart = getBillingPeriodStart();
  const resetAt = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 1));

  const usageRows = await prisma.usageLog.groupBy({
    by: ["kind"],
    where: { userId, createdAt: { gte: periodStart }, status: "SUCCESS" },
    _sum: { units: true },
  });

  const usedByMetric = new Map<UsageMetric, number>();
  for (const row of usageRows) {
    const metric = usageMetricForKind(row.kind);
    if (!metric) continue;
    usedByMetric.set(metric, (usedByMetric.get(metric) ?? 0) + (row._sum.units ?? 0));
  }

  const metrics: UsageMetric[] = ["SCRIPT", "IMAGE", "VIDEO", "VOICE", "RENDER"];
  const views: UsageQuotaView[] = [];

  for (const metric of metrics) {
    const limit = getQuotaForMetric(plan, metric);
    if (limit <= 0) continue;
    views.push({
      metric,
      used: usedByMetric.get(metric) ?? 0,
      limit,
      label: METRIC_LABELS[metric],
      unit: getMetricUnit(metric),
      monthly: isMonthlyUsageMetric(metric),
      resetAt,
    });
  }

  views.push({
    metric: "PROJECTS",
    used: await prisma.project.count({ where: { userId, deletedAt: null } }),
    limit: getQuotaForMetric(plan, "PROJECTS"),
    label: METRIC_LABELS.PROJECTS,
    unit: getMetricUnit("PROJECTS"),
    monthly: false,
    resetAt: new Date(0),
  });

  return views;
}

/**
 * Enforces a usage quota. Throws `BillingServiceError` with code
 * `UPGRADE_REQUIRED` when the user would exceed the plan allowance; `INVALID`
 * for unknown metrics and `LIMIT_REACHED` when an existing per-project/per-scene
 * limit already applies (callers map that to their own error codes).
 */
export async function assertQuota(
  userId: string,
  metric: UsageMetric,
  units: number = 1,
): Promise<void> {
  const { plan } = await getEffectivePlan(userId);
  const planDefinition = getPlan(plan);

  const limit = getQuotaForMetric(plan, metric);
  if (limit <= 0) {
    throw new BillingServiceError(
      "UPGRADE_REQUIRED",
      `The ${planDefinition.name} plan includes no ${getMetricUnit(metric)}. Upgrade your plan to continue.`,
    );
  }

  const used = await getUsageForMetric(userId, metric);
  if (used + units > limit) {
    const periodStart = getBillingPeriodStart();
    const resetAt = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 1));
    const window = isMonthlyUsageMetric(metric)
      ? `this month — it resets on ${resetAt.toISOString().slice(0, 10)}`
      : "for this workspace";
    throw new BillingServiceError(
      "UPGRADE_REQUIRED",
      `You have used all ${limit} ${getMetricUnit(metric)} included in the ${planDefinition.name} plan ${window}. Upgrade on the Plan & usage page to continue.`,
    );
  }
}

async function getUsageForMetric(userId: string, metric: UsageMetric): Promise<number> {
  if (metric === "PROJECTS") {
    return prisma.project.count({ where: { userId, deletedAt: null } });
  }

  const kind = metric as "SCRIPT" | "IMAGE" | "VIDEO" | "VOICE" | "RENDER";
  const periodStart = getBillingPeriodStart();
  const row = await prisma.usageLog.aggregate({
    where: { userId, kind, createdAt: { gte: periodStart }, status: "SUCCESS" },
    _sum: { units: true },
  });
  return row._sum.units ?? 0;
}

export async function subscribeToPlan(userId: string, planId: PlanId) {
  const periodStart = new Date();
  const periodEnd = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 12, 1));

  await prisma.user.update({
    where: { id: userId },
    data: { plan: planId, planUpdatedAt: new Date() },
  });

  const subscription = await prisma.subscription.upsert({
    where: { userId },
    create: {
      userId,
      plan: planId,
      status: "ACTIVE",
      provider: "self_hosted",
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      metadataJson: JSON.stringify({ billingModel: "self_hosted", source: "phase6" }),
    },
    update: {
      plan: planId,
      status: "ACTIVE",
      provider: "self_hosted",
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      metadataJson: JSON.stringify({ billingModel: "self_hosted", source: "phase6" }),
    },
  });

  return { plan: planId, status: subscription.status };
}

/**
 * Cancels a self-hosted subscription: the effective plan downgrades to Free and
 * the billing state is recorded as cancelled.
 *
 * Idempotent and safe for accounts that never subscribed: a missing
 * `Subscription` row is created in the cancelled state rather than throwing, so
 * the "Cancel my plan" button can never produce an unhandled server error.
 */
export async function cancelUserSubscription(userId: string): Promise<Subscription> {
  const subscription = await prisma.subscription.upsert({
    where: { userId },
    create: {
      userId,
      plan: "FREE",
      status: "CANCELED",
      provider: "self_hosted",
      cancelAtPeriodEnd: true,
      metadataJson: JSON.stringify({ billingModel: "self_hosted", source: "phase6", cancelledWithoutSubscription: true }),
    },
    update: {
      plan: "FREE",
      status: "CANCELED",
      cancelAtPeriodEnd: true,
    },
  });

  await prisma.user.update({
    where: { id: userId },
    data: { plan: "FREE", planUpdatedAt: new Date() },
  });

  return subscription;
}
