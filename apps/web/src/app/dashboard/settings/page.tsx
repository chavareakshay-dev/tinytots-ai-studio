import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Database, HardDrive, KeyRound, Server, ShieldCheck } from "lucide-react";
import { formatDate } from "@tinytots/shared";
import { requireUser } from "@/lib/auth/authorization";
import { getEnv } from "@/lib/env";
import { getProviderStatuses, getSystemSnapshot, getVideoEngineStatus } from "@/lib/system";
import { prisma } from "@/lib/db";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeSelector } from "@/components/theme/theme-toggle";
import { ProfileForm } from "@/features/settings/components/profile-form";
import { PasswordForm, SignOutOtherSessions } from "@/features/settings/components/security-forms";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const SECTIONS = [
  { id: "profile", label: "Profile" },
  { id: "security", label: "Security" },
  { id: "appearance", label: "Appearance" },
  { id: "providers", label: "Providers" },
  { id: "system", label: "System" },
];

function Section({
  id,
  title,
  description,
  children,
  action,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          {action}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </section>
  );
}

export default async function SettingsPage() {
  const user = await requireUser();
  const [profile, providers, engine, env] = await Promise.all([
    prisma.profile.findUnique({ where: { userId: user.id } }),
    Promise.resolve(getProviderStatuses()),
    getVideoEngineStatus(),
    Promise.resolve(getEnv()),
  ]);
  const system = getSystemSnapshot();

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Account</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">Settings</h1>
        <p className="mt-1 text-[13px] text-muted">
          Profile, security and the real state of your providers.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[168px_minmax(0,1fr)]">
        <nav className="hidden lg:block" aria-label="Settings sections">
          <div className="sticky top-20 space-y-0.5">
            {SECTIONS.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="block rounded-md px-2.5 py-1.5 text-[12px] text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
              >
                {section.label}
              </a>
            ))}
            <Link
              href="/dashboard/roadmap"
              className="mt-2 flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[12px] text-accent hover:bg-accent-soft"
            >
              Roadmap
              <ArrowRight className="size-3" aria-hidden />
            </Link>
          </div>
        </nav>

        <div className="space-y-4">
          <Section
            id="profile"
            title="Profile"
            description="How you appear inside the studio."
            action={<Badge tone="neutral">{user.role === "ADMIN" ? "Administrator" : "Creator"}</Badge>}
          >
            <ProfileForm
              profile={{
                name: user.name,
                email: user.email,
                bio: profile?.bio ?? null,
                timezone: profile?.timezone ?? "UTC",
                locale: profile?.locale ?? "en",
              }}
            />
          </Section>

          <Section
            id="security"
            title="Security"
            description="Passwords are hashed with bcrypt. Sessions are stored hashed and expire automatically."
            action={<ShieldCheck className="size-4 text-accent" aria-hidden />}
          >
            <div className="space-y-5">
              <PasswordForm />
              <div className="border-t border-border pt-4">
                <SignOutOtherSessions />
              </div>
              <div className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
                Sessions last {env.AUTH_SESSION_TTL_DAYS} days. Password resets revoke every session.
                There is no email provider configured yet, so reset links are printed to the
                server console and, in development only, shown on screen.
              </div>
            </div>
          </Section>

          <Section
            id="appearance"
            title="Appearance"
            description="A single theme setting, applied across the app and remembered on this device."
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[13px] font-medium text-foreground">Color theme</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Follow your system preference, or choose explicitly.
                </p>
              </div>
              <ThemeSelector />
            </div>
          </Section>

          <Section
            id="providers"
            title="AI providers"
            description="Configuration is read from environment variables. Secrets are never stored in the database or sent to the browser."
            action={<KeyRound className="size-4 text-muted" aria-hidden />}
          >
            <div className="space-y-3">
              <Alert tone="info" title="Script generation follows your configuration">
                The default is the deterministic mock provider, which is free and always labelled.
                Gemini or Ollama become active only when you set their environment variables and
                select them. Image, voice and animation connectors are inactive until you configure
                them; unconfigured providers fail loudly instead of substituting mock output.
              </Alert>

              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                {providers.map((provider) => {
                  const active = provider.availability === "available";
                  return (
                    <li key={`${provider.kind}-${provider.id}`} className="p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="text-[13px] font-medium text-foreground">
                            {provider.name}
                          </span>
                          <Badge tone="outline" className="capitalize">
                            {provider.kind}
                          </Badge>
                        </div>
                        <Badge
                          tone={
                            provider.isMock
                              ? "warning"
                              : active
                                ? "success"
                                : provider.availability === "unavailable"
                                  ? "warning"
                                  : "neutral"
                          }
                        >
                          {provider.isMock
                            ? "Mock only"
                            : active
                              ? "Active"
                              : provider.availability === "unavailable"
                                ? "Not active"
                                : "Not configured"}
                        </Badge>
                      </div>
                      {provider.reason ? (
                        <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{provider.reason}</p>
                      ) : null}
                      {provider.requiredEnv.length > 0 ? (
                        <p className="mt-1.5 font-mono text-[10px] text-muted">
                          Env: {provider.requiredEnv.join(", ")}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              <p className="text-[11px] leading-relaxed text-muted">
                Selecting a provider that is not implemented fails loudly — it never silently returns
                mock data as if it were real. See{" "}
                <span className="font-mono">docs/AI-PROVIDERS.md</span> for the full matrix.
              </p>
            </div>
          </Section>

          <Section
            id="system"
            title="System"
            description="Read-only environment facts from this server process."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { icon: Database, label: "Database", value: system.databaseProvider },
                {
                  icon: HardDrive,
                  label: "Storage",
                  value: system.storageConfigured ? "Local storage configured" : "Not configured",
                },
                { icon: Server, label: "Node.js", value: system.nodeVersion },
                { icon: ShieldCheck, label: "App version", value: `${system.appVersion} · Phase 5` },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-start gap-2.5 rounded-lg border border-border px-3 py-2.5"
                >
                  <item.icon className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-[10px] font-medium tracking-wide text-muted uppercase">
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-[12px] text-foreground">{item.value}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-2 border-t border-border pt-3">
              <p className="text-[11px] font-medium text-foreground">Video engine</p>
              {engine.tools.map((tool) => (
                <div key={tool.name} className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted">
                    {tool.name}{" "}
                    {tool.version ? <span className="font-mono">v{tool.version}</span> : null}
                  </span>
                  <Badge tone={tool.available ? "success" : "warning"}>
                    {tool.available ? "Available" : "Missing"}
                  </Badge>
                </div>
              ))}
              <p className="text-[11px] leading-relaxed text-muted">{engine.hint}</p>
            </div>
          </Section>

          <section id="danger" className="scroll-mt-20">
            <Card className="border-danger/25">
              <CardHeader>
                <CardTitle className="text-danger">Danger zone</CardTitle>
                <CardDescription>Destructive account actions are intentionally limited.</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-[11px] leading-relaxed text-muted">
                  Account deletion is not available yet. Ask an administrator to suspend or
                  remove your account, or delete your local database only after making a backup.
                  Member since {formatDate(profile?.createdAt ?? new Date())}.
                </p>
                <div className="mt-3">
                  <Button intent="secondary" size="sm" disabled>
                    Delete account (not available)
                  </Button>
                </div>
              </CardContent>
            </Card>
          </section>
        </div>
      </div>
    </div>
  );
}
