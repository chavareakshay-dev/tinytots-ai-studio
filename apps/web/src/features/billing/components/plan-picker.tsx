"use client";

import { useActionState, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { PLANS, type PlanId, type UsageQuotaView } from "@tinytots/shared";
import { cancelSubscriptionAction, subscribeAction, type BillingActionState } from "../actions";

const PLAN_ORDER: PlanId[] = ["FREE", "CREATOR", "STUDIO"];

function usagePercent(used: number, limit: number): number {
  if (limit <= 0) return 100;
  return Math.min(100, Math.round((used / limit) * 100));
}

export function PlanPicker({
  currentPlan,
  quotas,
}: {
  currentPlan: PlanId;
  quotas: UsageQuotaView[];
}) {
  const [subscribeState, subscribeFormAction, subscribePending] = useActionState<
    BillingActionState | null,
    FormData
  >(subscribeAction, null);
  const [cancelState, cancelFormAction, cancelPending] = useActionState<
    BillingActionState | null,
    FormData
  >(cancelSubscriptionAction, null);
  const { toast } = useToast();

  useEffect(() => {
    if (subscribeState?.ok) {
      toast({ title: "Plan updated", description: subscribeState.message, tone: "success" });
    } else if (subscribeState && !subscribeState.ok) {
      toast({
        title: "Could not update plan",
        description: subscribeState.message ?? "Please try again.",
        tone: "error",
      });
    }
  }, [subscribeState, toast]);

  useEffect(() => {
    if (cancelState?.ok) {
      toast({ title: "Subscription cancelled", description: cancelState.message, tone: "success" });
    } else if (cancelState && !cancelState.ok) {
      toast({
        title: "Could not cancel",
        description: cancelState.message ?? "Please try again.",
        tone: "error",
      });
    }
  }, [cancelState, toast]);

  const currentPlanDefinition = PLANS[currentPlan] ?? PLANS.FREE;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Current plan</CardTitle>
          <CardDescription>Your quotas apply immediately and reset monthly.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold text-foreground">{currentPlanDefinition.name}</span>
            <Badge tone="accent">Active</Badge>
          </div>
          <p className="text-[13px] text-muted">
            ${(currentPlanDefinition.monthlyPriceCents / 100).toFixed(2)}/month · self-hosted billing · no
            payment processor is contacted by this build.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Usage this month</CardTitle>
          <CardDescription>Tracked from real provider usage events.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {quotas.length === 0 ? (
            <p className="text-[13px] text-muted">No tracked usage yet this cycle.</p>
          ) : (
            quotas.map((quota) => {
              const percent = usagePercent(quota.used, quota.limit);
              return (
                <div key={quota.metric} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="font-medium text-foreground">{quota.label}</span>
                    <span className="tabular-nums text-muted">
                      {quota.used.toLocaleString()} / {quota.limit.toLocaleString()} {quota.unit}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        {PLAN_ORDER.map((planId) => {
          const plan = PLANS[planId];
          const isCurrent = planId === currentPlan;

          return (
            <Card key={plan.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">{plan.name}</CardTitle>
                  {isCurrent ? <Badge tone="accent">Current</Badge> : <Badge tone="neutral">Self-hosted</Badge>}
                </div>
                <CardDescription>{plan.tagline}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                <p className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                  ${(plan.monthlyPriceCents / 100).toFixed(0)}
                  <span className="text-xs font-medium text-muted">/month</span>
                </p>
                <dl className="space-y-1 text-[11px] text-muted">
                  <div className="flex justify-between">
                    <dt>Projects</dt>
                    <dd className="tabular-nums text-foreground">{plan.quota.projects}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Scripts / month</dt>
                    <dd className="tabular-nums text-foreground">{plan.quota.scripts}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Images / month</dt>
                    <dd className="tabular-nums text-foreground">{plan.quota.images}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Renders / month</dt>
                    <dd className="tabular-nums text-foreground">{plan.quota.renders}</dd>
                  </div>
                </dl>
                {isCurrent ? (
                  <Button type="button" disabled>
                    Current plan
                  </Button>
                ) : (
                  <form action={subscribeFormAction} className="mt-auto">
                    <input type="hidden" name="plan" value={planId} />
                    <Button type="submit" disabled={subscribePending}>
                      {subscribePending ? "Switching…" : `Switch to ${plan.name}`}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Cancellation</CardTitle>
          <CardDescription>Switching plans or cancelling keeps your projects and media.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={cancelFormAction}>
            <Button type="submit" intent="secondary" disabled={cancelPending}>
              {cancelPending ? "Cancelling…" : "Cancel my plan"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
