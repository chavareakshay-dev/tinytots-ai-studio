import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban, Film, Search, ShieldCheck, UserCheck, Users, Activity, AlertTriangle } from "lucide-react";
import { formatDate, formatDateTime, USER_STATUS_LABELS } from "@tinytots/shared";
import { requireAdmin } from "@/lib/auth/authorization";
import { prisma } from "@/lib/db";
import { AdminUserRow, type AdminUser } from "@/features/admin/components/admin-user-row";
import { getAuditStats, listAuditLogs } from "@/features/audit/service";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { StatCard } from "@/components/dashboard/stat-card";

export const metadata: Metadata = { title: "Admin" };
export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";

  const where = q
    ? {
        OR: [{ name: { contains: q } }, { email: { contains: q } }],
      }
    : {};

  const [users, totalUsers, activeUsers, adminCount, projectCount] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { _count: { select: { projects: { where: { deletedAt: null } } } } },
    }),
    prisma.user.count(),
    prisma.user.count({ where: { status: "ACTIVE" } }),
    prisma.user.count({ where: { role: "ADMIN" } }),
    prisma.project.count({ where: { deletedAt: null } }),
  ]);

  const [renderTotals, usageLast30Days, auditStats, recentAudit] = await Promise.all([
    Promise.all([
      prisma.renderingJob.count(),
      prisma.renderingJob.count({ where: { status: "COMPLETED" } }),
      prisma.renderingJob.count({ where: { status: "FAILED" } }),
    ]),
    prisma.usageLog.count({ where: { createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } }),
    getAuditStats(),
    listAuditLogs({ take: 12 }),
  ]);
  const renderCount = renderTotals[0];
  const completedRenderCount = renderTotals[1];
  const failedRenderCount = renderTotals[2];

  const rows: AdminUser[] = users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    roleLabel: user.role === "ADMIN" ? "Admin" : "User",
    statusLabel:
      USER_STATUS_LABELS[user.status as keyof typeof USER_STATUS_LABELS] ?? user.status,
    joined: formatDate(user.createdAt),
    projectCount: user._count.projects,
    isSelf: user.id === admin.id,
    plan: user.plan,
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
            Administration
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Users
            <Badge tone="primary">Admin only</Badge>
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            Manage roles and account status. Suspending a user revokes every session immediately.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Users" value={totalUsers} hint="All accounts in this deployment." icon={Users} tone="accent" />
        <StatCard label="Active" value={activeUsers} hint="Accounts allowed to sign in." icon={UserCheck} />
        <StatCard label="Admins" value={adminCount} hint="At least one admin always remains." icon={ShieldCheck} />
        <StatCard label="Projects" value={projectCount} hint="Across every workspace." icon={FolderKanban} />
      </div>

      <Alert tone="info" title="Admin scope">
        Roles and suspension are live. Usage limits, billing plans and audit exports arrive in
        Phase 6 — nothing here implies a payment system exists.
      </Alert>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Renders completed"
          value={completedRenderCount}
          hint={`${failedRenderCount} failed · ${renderCount} total`}
          icon={Film}
          tone="accent"
        />
        <StatCard label="Usage events (30d)" value={usageLast30Days} hint="Provider, voice and render calls logged" icon={Activity} />
        <StatCard label="Audit events (24h)" value={auditStats.last24h} hint={`${auditStats.total} recorded all-time`} icon={ShieldCheck} tone="neutral" />
        <StatCard label="Failed renders" value={failedRenderCount} hint="Across all users" icon={AlertTriangle} tone="danger" />
      </div>

      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>All accounts</CardTitle>
              <CardDescription>
                Showing {rows.length} of {totalUsers} user{totalUsers === 1 ? "" : "s"}.
              </CardDescription>
            </div>

            <form action="/dashboard/admin" method="get" className="flex w-full gap-2 sm:w-auto">
              <div className="relative w-full sm:w-60">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted"
                  aria-hidden
                />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Search name or email"
                  className="pl-9"
                  aria-label="Search users"
                />
              </div>
              <Button type="submit" intent="secondary" size="md">
                Search
              </Button>
              {q ? (
                <Link
                  href="/dashboard/admin"
                  className="inline-flex items-center rounded-md px-2 text-xs text-muted hover:text-foreground"
                >
                  Clear
                </Link>
              ) : null}
            </form>
          </div>
        </CardHeader>

        <CardContent className="px-0 pb-0">
          {rows.length === 0 ? (
            <div className="px-5 pb-5">
              <EmptyState
                icon={Users}
                title="No users found"
                description="Try a different search term."
                className="border-0 bg-transparent"
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left">
                <thead>
                  <tr className="border-y border-border bg-surface-muted/50 text-[10px] font-semibold tracking-wider text-muted uppercase">
                    <th scope="col" className="px-4 py-2.5">User</th>
                    <th scope="col" className="px-4 py-2.5">Access</th>
                    <th scope="col" className="hidden px-4 py-2.5 md:table-cell">Joined</th>
                    <th scope="col" className="px-4 py-2.5">Update</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((user) => (
                    <AdminUserRow key={user.id} user={user} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Audit trail</CardTitle>
          <CardDescription>Latest administrative and billing actions.</CardDescription>
        </CardHeader>
        <CardContent>
          {recentAudit.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No audit events yet"
              description="Administrative and billing actions will be recorded here."
              className="border-0 bg-transparent py-6"
            />
          ) : (
            <ul className="divide-y divide-border">
              {recentAudit.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5 text-[12px]">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{entry.action}</p>
                    <p className="truncate text-muted">
                      {entry.targetType ?? "—"}
                      {entry.targetId ? ` · ${entry.targetId}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-muted">{formatDateTime(entry.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-[11px] leading-relaxed text-muted">
        Accounts are stored locally in SQLite for now. Multi-tenant isolation is enforced by
        ownership checks on every query; see <span className="font-mono">docs/DATABASE.md</span>.
      </p>
    </div>
  );
}
