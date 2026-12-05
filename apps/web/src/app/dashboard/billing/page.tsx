import type { Metadata } from "next";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PLANS, type PlanDefinition, type PlanId, type UsageQuotaView } from "@tinytots/shared";
import { requireUser } from "@/lib/auth/authorization";
import { getEffectivePlan, getUsageQuotas } from "@/features/billing/service";
import { PlanPicker } from "@/features/billing/components/plan-picker";

export const metadata: Metadata = { title: "Plan & usage" };
export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const user = await requireUser();
  const { plan, subscription, status } = await getEffectivePlan(user.id);
  const quotas: UsageQuotaView[] = await getUsageQuotas(user.id);
  const planId = (plan ?? "FREE") as PlanId;
  const planDefinition: PlanDefinition | undefined = PLANS[planId];

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Workspace</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          Plan &amp; usage
        </h1>
        <p className="mt-1 text-[13px] text-muted">
          Quotas are enforced server-side. No payment is processed by this build and no hosted
          checkout is integrated; plan changes take effect immediately.
        </p>
      </div>

      <Alert tone="info" title="Self-hosted billing">
        This deployment runs the <span className="font-medium text-foreground">self-hosted</span> billing
        model. No payment processor is contacted and no card is stored. Upgrade requests are recorded
        against your plan immediately.
        {subscription ? (
          <span className="block pt-1 text-[12px]">
            Subscription status: <Badge tone="neutral">{status ?? "ACTIVE"}</Badge>
          </span>
        ) : null}
      </Alert>

      <PlanPicker currentPlan={planId} quotas={quotas} />

      {planDefinition ? (
        <Card>
          <CardHeader>
            <CardTitle>{planDefinition.name} allowance</CardTitle>
            <CardDescription>
              {planDefinition.quota.projects} projects lifetime · {planDefinition.quota.scripts} scripts,{" "}
              {planDefinition.quota.images} images, {planDefinition.quota.videos} videos,{" "}
              {planDefinition.quota.voice} seconds of narration and {planDefinition.quota.renders}{" "}
              renders / month.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-[12px] text-muted">
              {planId} · ${(planDefinition.monthlyPriceCents / 100).toFixed(2)}/month ·{" "}
              {planDefinition.billingModel} billing.
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
