import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  getBillingPeriodStart,
  getMetricUnit,
  getQuotaForMetric,
  PLANS,
  type UsageMetric,
} from "@tinytots/shared";
import {
  assertQuota,
  BillingServiceError,
  cancelUserSubscription,
  getEffectivePlan,
  getUsageQuotas,
  subscribeToPlan,
} from "@/features/billing/service";
import { createTestUser, resetDatabase } from "./helpers";

beforeEach(async () => {
  await resetDatabase();
});

/** Records successful usage so the quota window has something to count. */
async function logUsage(
  userId: string,
  kind: "SCRIPT" | "IMAGE" | "VOICE" | "VIDEO" | "RENDER",
  units: number,
) {
  await prisma.usageLog.create({
    data: { userId, kind, provider: "mock", status: "SUCCESS", units },
  });
}

describe("billing · plans and quotas", () => {
  it("resolves the default free plan for a new user", async () => {
    const user = await createTestUser();
    const effective = await getEffectivePlan(user.id);

    expect(effective.plan).toBe("FREE");
    expect(effective.planDefinition.id).toBe("FREE");
    expect(effective.planDefinition.quota.scripts).toBe(20);
  });

  it("exposes the three self-hosted plans with unchanged limits", () => {
    expect(Object.keys(PLANS).sort()).toEqual(["CREATOR", "FREE", "STUDIO"]);
    expect(PLANS.FREE.quota).toEqual({
      projects: 10,
      scripts: 20,
      images: 40,
      videos: 20,
      voice: 30,
      renders: 10,
    });
    expect(PLANS.CREATOR.quota.projects).toBe(50);
    expect(PLANS.STUDIO.quota.projects).toBe(200);
    expect(PLANS.CREATOR.monthlyPriceCents).toBe(900);
  });

  it("has no hosted billing provider in the plan catalogue", () => {
    for (const plan of Object.values(PLANS)) {
      expect(plan.billingModel).toBe("self_hosted");
    }
  });

  it("counts monthly usage from successful usage logs only", async () => {
    const user = await createTestUser();

    await prisma.usageLog.createMany({
      data: [
        { userId: user.id, kind: "SCRIPT", provider: "mock", status: "SUCCESS", units: 5 },
        { userId: user.id, kind: "SCRIPT", provider: "mock", status: "SUCCESS", units: 4 },
        { userId: user.id, kind: "SCRIPT", provider: "mock", status: "FAILED", units: 99 },
      ],
    });

    const quotas = await getUsageQuotas(user.id);
    const scripts = quotas.find((quota) => quota.metric === "SCRIPT");

    expect(scripts?.used).toBe(9);
    expect(scripts?.limit).toBe(20);
    expect(scripts?.monthly).toBe(true);
    expect(scripts?.resetAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("allows usage inside the free plan allowance", async () => {
    const user = await createTestUser();
    await logUsage(user.id, "SCRIPT", 19);

    await expect(assertQuota(user.id, "SCRIPT" as UsageMetric)).resolves.toBeUndefined();
  });
});

describe("billing · quota enforcement messages (D1)", () => {
  it("rejects an exceeded script quota with an upgrade message", async () => {
    const user = await createTestUser();
    await logUsage(user.id, "SCRIPT", 20);

    await expect(assertQuota(user.id, "SCRIPT" as UsageMetric)).rejects.toMatchObject({
      code: "UPGRADE_REQUIRED",
    });

    const error = await assertQuota(user.id, "SCRIPT" as UsageMetric).catch((e) => e);
    expect(error).toBeInstanceOf(BillingServiceError);
    expect(error.message).toContain("Free plan");
    expect(error.message).toContain("Plan & usage");
    expect(error.message).toContain("20 scripts");
    // The old generic message must be gone.
    expect(error.message).not.toContain("Something went wrong");
  });

  it("rejects an exceeded image quota", async () => {
    const user = await createTestUser();
    await logUsage(user.id, "IMAGE", 40);

    const error = await assertQuota(user.id, "IMAGE" as UsageMetric).catch((e) => e);
    expect(error).toBeInstanceOf(BillingServiceError);
    expect(error.code).toBe("UPGRADE_REQUIRED");
    expect(error.message).toContain("40 images");
  });

  it("rejects an exceeded voice quota and names seconds, not minutes", async () => {
    const user = await createTestUser();
    await logUsage(user.id, "VOICE", 30);

    const error = await assertQuota(user.id, "VOICE" as UsageMetric).catch((e) => e);
    expect(error).toBeInstanceOf(BillingServiceError);
    expect(error.code).toBe("UPGRADE_REQUIRED");
    expect(error.message).toContain("seconds of narration");
    expect(error.message).not.toContain("minutes");
  });

  it("enforces the monthly render quota", async () => {
    const user = await createTestUser();
    for (let i = 0; i < 10; i += 1) await logUsage(user.id, "RENDER", 1);

    await expect(assertQuota(user.id, "RENDER" as UsageMetric)).rejects.toBeInstanceOf(
      BillingServiceError,
    );
  });

  it("gives a CREATOR user headroom the FREE plan does not have", async () => {
    const user = await createTestUser();
    await subscribeToPlan(user.id, "CREATOR");
    await logUsage(user.id, "SCRIPT", 25);

    // Over the FREE limit of 20, inside CREATOR's 100.
    await expect(assertQuota(user.id, "SCRIPT" as UsageMetric)).resolves.toBeUndefined();
  });
});

describe("billing · voice quota units (D5)", () => {
  it("labels voice usage in seconds", () => {
    expect(getMetricUnit("VOICE")).toBe("seconds of narration");
    expect(getMetricUnit("SCRIPT")).toBe("scripts");
    expect(getMetricUnit("PROJECTS")).toBe("projects");
  });

  it("reports voice usage and limit in the same unit as the usage log", async () => {
    const user = await createTestUser();
    await logUsage(user.id, "VOICE", 12);

    const quotas = await getUsageQuotas(user.id);
    const voice = quotas.find((quota) => quota.metric === "VOICE");

    expect(voice?.used).toBe(12);
    expect(voice?.limit).toBe(30);
    expect(voice?.unit).toBe("seconds of narration");
    expect(voice?.label).toBe("Narration");
    // Remaining allowance is consistent with the logged seconds.
    expect((voice?.limit ?? 0) - (voice?.used ?? 0)).toBe(18);
  });

  it("keeps the lifetime project quota separate from monthly windows", async () => {
    const user = await createTestUser();
    const quotas = await getUsageQuotas(user.id);
    const projects = quotas.find((quota) => quota.metric === "PROJECTS");

    expect(projects?.monthly).toBe(false);
    expect(projects?.limit).toBe(getQuotaForMetric("FREE", "PROJECTS"));
    expect(getBillingPeriodStart().getUTCDate()).toBe(1);
  });
});

describe("billing · subscription cancellation (D2)", () => {
  it("cancels without throwing when the user never had a subscription", async () => {
    const user = await createTestUser();
    expect(await prisma.subscription.findUnique({ where: { userId: user.id } })).toBeNull();

    const subscription = await cancelUserSubscription(user.id);

    expect(subscription.status).toBe("CANCELED");
    expect(subscription.cancelAtPeriodEnd).toBe(true);
    expect(subscription.plan).toBe("FREE");

    const after = await prisma.user.findUnique({ where: { id: user.id } });
    expect(after?.plan).toBe("FREE");
  });

  it("is idempotent across repeated cancellations", async () => {
    const user = await createTestUser();
    await subscribeToPlan(user.id, "CREATOR");

    const first = await cancelUserSubscription(user.id);
    const second = await cancelUserSubscription(user.id);

    expect(first.status).toBe("CANCELED");
    expect(second.status).toBe("CANCELED");
    // Same row updated, not duplicated.
    expect(await prisma.subscription.count({ where: { userId: user.id } })).toBe(1);
    expect((await getEffectivePlan(user.id)).plan).toBe("FREE");
  });

  it("downgrades an active paid plan to FREE on cancellation", async () => {
    const user = await createTestUser();
    await subscribeToPlan(user.id, "STUDIO");
    expect((await getEffectivePlan(user.id)).plan).toBe("STUDIO");

    await cancelUserSubscription(user.id);

    const effective = await getEffectivePlan(user.id);
    expect(effective.plan).toBe("FREE");
    expect(effective.status).toBe("CANCELED");
  });
});
