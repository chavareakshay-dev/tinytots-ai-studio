import { startOfMonth } from "./utils";

/**
 * SaaS plan catalog — Phase 6.
 *
 * Plans are enforced server-side and mirrored to the user. The only billing
 * provider is `self_hosted`: no payment processor is required and the operator
 * assigns plans directly. There is no hosted checkout integration in this build.
 */

export const PLAN_IDS = ["FREE", "CREATOR", "STUDIO"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const SUBSCRIPTION_STATUSES = [
  "ACTIVE",
  "TRIALING",
  "PAST_DUE",
  "CANCELED",
  "INCOMPLETE",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Monthly usage metrics tracked per user. `PROJECTS` is lifetime, not monthly. */
export const USAGE_METRICS = [
  "PROJECTS",
  "SCRIPT",
  "IMAGE",
  "VIDEO",
  "VOICE",
  "RENDER",
] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

export function isUsageMetric(value: string): value is UsageMetric {
  return (USAGE_METRICS as readonly string[]).includes(value);
}

/** A quota is a monthly unit allowance unless the metric is the lifetime project count. */
export function isMonthlyUsageMetric(metric: UsageMetric): boolean {
  return metric !== "PROJECTS";
}

export type PlanQuota = {
  /** Lifetime (not monthly) allowance of private projects. */
  projects: number;
  /** Monthly unit allowances for generation and render workloads. */
  scripts: number;
  images: number;
  videos: number;
  /**
   * Monthly narration allowance. One unit = one second of generated audio, which
   * is how `UsageLog` records VOICE usage (see `audio/service.ts`).
   */
  voice: number;
  renders: number;
};

export type UsageQuotaView = {
  metric: UsageMetric;
  /** Units already consumed inside the current window. */
  used: number;
  /** Allowance for the current window (lifetime count for `PROJECTS`). */
  limit: number;
  /** Human readable unit label, e.g. "Scripts". */
  label: string;
  /** Short unit noun appended to counts, e.g. "seconds" or "renders". */
  unit: string;
  monthly: boolean;
  resetAt: Date;
};

export type PlanDefinition = {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyPriceCents: number;
  currency: "USD";
  billingModel: "self_hosted";
  quota: PlanQuota;
};

export const PLANS: Record<PlanId, PlanDefinition> = {
  FREE: {
    id: "FREE",
    name: "Free",
    tagline: "Try the whole studio once a month.",
    monthlyPriceCents: 0,
    currency: "USD",
    billingModel: "self_hosted",
    quota: { projects: 10, scripts: 20, images: 40, videos: 20, voice: 30, renders: 10 },
  },
  CREATOR: {
    id: "CREATOR",
    name: "Creator",
    tagline: "Personal storytelling on repeat.",
    monthlyPriceCents: 900,
    currency: "USD",
    billingModel: "self_hosted",
    quota: { projects: 50, scripts: 100, images: 300, videos: 100, voice: 250, renders: 50 },
  },
  STUDIO: {
    id: "STUDIO",
    name: "Studio",
    tagline: "Team-scale stories without per-seat math.",
    monthlyPriceCents: 2_900,
    currency: "USD",
    billingModel: "self_hosted",
    quota: { projects: 200, scripts: 500, images: 2_000, videos: 400, voice: 1_000, renders: 200 },
  },
};

export const DEFAULT_PLAN: PlanId = "FREE";

/** Maps a stored UsageLog kind onto a tracked billing metric. */
export function usageMetricForKind(kind: string): UsageMetric | null {
  switch (kind) {
    case "SCRIPT":
      return "SCRIPT";
    case "IMAGE":
      return "IMAGE";
    case "VIDEO":
      return "VIDEO";
    case "VOICE":
      return "VOICE";
    case "RENDER":
      return "RENDER";
    default:
      return null;
  }
}

export function getPlan(planId: string | null | undefined): PlanDefinition {
  const id = (planId ?? DEFAULT_PLAN) as PlanId;
  return PLANS[id] ?? PLANS.FREE;
}

/** Short unit noun for a metric, used in quota labels and error messages. */
export function getMetricUnit(metric: UsageMetric): string {
  switch (metric) {
    case "PROJECTS":
      return "projects";
    case "SCRIPT":
      return "scripts";
    case "IMAGE":
      return "images";
    case "VIDEO":
      return "videos";
    case "VOICE":
      return "seconds of narration";
    case "RENDER":
      return "renders";
    default:
      return "units";
  }
}

export function getQuotaForMetric(planId: string | null | undefined, metric: UsageMetric): number {
  const quota = getPlan(planId).quota;
  if (metric === "PROJECTS") return quota.projects;
  switch (metric) {
    case "SCRIPT":
      return quota.scripts;
    case "IMAGE":
      return quota.images;
    case "VIDEO":
      return quota.videos;
    case "VOICE":
      return quota.voice;
    case "RENDER":
      return quota.renders;
    default:
      return 0;
  }
}

/** Starts the current UTC month — the billing window for monthly quotas. */
export function getBillingPeriodStart(date: Date = new Date()): Date {
  return startOfMonth(date);
}
