import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  Clapperboard,
  Database,
  Film,
  FolderKanban,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Info,
  Mic2,
  PenLine,
  Plus,
  Settings,
  Sparkles,
  Terminal,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatDate, getInitials } from "@tinytots/shared";
import { requireUser } from "@/lib/auth/authorization";
import { getVideoEngineStatus, getProviderStatuses } from "@/lib/system";
import { getDashboardData } from "@/features/dashboard/queries";
import { StatCard } from "@/components/dashboard/stat-card";
import { ProjectStatusBadge } from "@/components/projects/project-status-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const PROVIDER_ICONS: Record<string, LucideIcon> = {
  script: PenLine,
  image: ImageIcon,
  video: Clapperboard,
  voice: Mic2,
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const user = await requireUser();
  const [data, providers, engine, params] = await Promise.all([
    getDashboardData(user.id),
    Promise.resolve(getProviderStatuses()),
    getVideoEngineStatus(),
    searchParams,
  ]);

  const firstName = user.name.split(/\s+/)[0] || "creator";
  const mockProviders = providers.filter((provider) => provider.isMock);
  const realProviders = providers.filter((provider) => !provider.isMock);
  const activeRealProviders = realProviders.filter(
    (provider) => provider.availability === "available",
  ).length;
  const ffmpeg = engine.tools.find((tool) => tool.name === "FFmpeg");

  const checklist = [
    {
      label: "Account created",
      done: true,
      hint: user.email,
      href: null,
    },
    {
      label: "Create your first project",
      done: data.projectCount > 0,
      hint:
        data.projectCount > 0
          ? `${data.projectCount} project${data.projectCount === 1 ? "" : "s"} in this workspace`
          : "Start with a title — everything else can wait.",
      href: "/dashboard/projects?new=1",
    },
    {
      label: "Install FFmpeg for rendering",
      done: engine.ready,
      hint: engine.ready
        ? `Detected${ffmpeg?.version ? ` · v${ffmpeg.version}` : ""}. Used by the Phase 5 render worker.`
        : "Rendering fails loudly until FFmpeg and FFprobe are on PATH.",
      href: null,
    },
    {
      label: "Write or generate a script",
      done: data.scriptCount > 0,
      hint:
        data.scriptCount > 0
          ? `${data.scriptCount} script${data.scriptCount === 1 ? "" : "s"} saved in your projects`
          : "Open a project to write one or generate a labelled draft.",
      href: "/dashboard/projects",
    },
    {
      label: "Add the cast and a scene image",
      done: data.characterCount > 0 && data.imageCount > 0,
      hint:
        data.characterCount > 0 && data.imageCount > 0
          ? `${data.characterCount} character${data.characterCount === 1 ? "" : "s"} · ${data.imageCount} image version${data.imageCount === 1 ? "" : "s"}`
          : "Add reusable characters, then generate a labelled mock still or use ComfyUI.",
      href: "/dashboard/characters",
    },
    {
      label: "Add narration or sound",
      done: data.voiceoverCount > 0 || data.audioAssetCount > 0,
      hint:
        data.voiceoverCount > 0 || data.audioAssetCount > 0
          ? `${data.voiceoverCount} narration take${data.voiceoverCount === 1 ? "" : "s"} · ${data.audioAssetCount} sound track${data.audioAssetCount === 1 ? "" : "s"}`
          : "Generate a labelled narration tone or add a local music/SFX track.",
      href: "/dashboard/voice",
    },
    {
      label: "Render your first video",
      done: data.renderCount > 0,
      hint:
        data.renderCount > 0
          ? `${data.renderCount} finished render${data.renderCount === 1 ? "" : "s"}${data.activeRenderCount > 0 ? ` · ${data.activeRenderCount} active` : ""}`
          : "Queue an MP4 from a project. The worker keeps running when you close the page.",
      href: "/dashboard/renders",
    },
  ];
  const completedSteps = checklist.filter((item) => item.done).length;
  const progress = Math.round((completedSteps / checklist.length) * 100);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
            Dashboard
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Welcome back, {firstName}.
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            A clear view of what is real in your studio today.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/projects?new=1" className={buttonVariants()}>
            <Plus className="size-4" aria-hidden />
            New project
          </Link>
          <Link
            href="/dashboard/roadmap"
            className={buttonVariants({ intent: "secondary" })}
          >
            Roadmap
          </Link>
        </div>
      </div>

      {params.reason === "forbidden" ? (
        <Alert tone="warning" title="Administrator access required">
          Your account does not have permission to open that page.
        </Alert>
      ) : null}

      <Alert tone="info" title="Phase 5 · Render &amp; export">
        Scripts, storyboards, characters, images, narration and sound are live. The background
        worker renders MP4 files with FFmpeg;{" "}
        {engine.ready ? (
          <span className="font-medium text-foreground">the video engine is ready</span>
        ) : (
          <span className="font-medium text-foreground">FFmpeg is not installed here yet</span>
        )}
        . Mock media stays labelled.{" "}
        <Link href="/dashboard/roadmap" className="font-medium text-accent underline underline-offset-2">
          See the roadmap
        </Link>
        .
      </Alert>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          label="Projects"
          value={data.projectCount}
          hint="Your private workspace. Soft-deleted projects are hidden."
          icon={FolderKanban}
          tone="accent"
        />
        <StatCard
          label="Characters"
          value={data.characterCount}
          hint="Reusable cast members with local reference images."
          icon={Users}
        />
        <StatCard
          label="Scene images"
          value={data.imageCount}
          hint="Every version is kept; the selected still is shown in the gallery."
          icon={ImageIcon}
        />
        <StatCard
          label="Narration takes"
          value={data.voiceoverCount}
          hint={`${data.voiceoverCount} narration take${data.voiceoverCount === 1 ? "" : "s"} and ${data.audioAssetCount} sound track${data.audioAssetCount === 1 ? "" : "s"}.`}
          icon={Mic2}
          tone={data.voiceoverCount > 0 ? "accent" : "neutral"}
        />
        <StatCard
          label="Renders"
          value={data.renderCount}
          hint={
            data.activeRenderCount > 0
              ? `${data.activeRenderCount} job${data.activeRenderCount === 1 ? "" : "s"} queued or rendering now.`
              : "Finished MP4 exports. The worker runs server-side."
          }
          icon={Film}
          tone={data.renderCount > 0 ? "accent" : "neutral"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
              <div>
                <CardTitle>Recent projects</CardTitle>
                <CardDescription>Continue where you left off.</CardDescription>
              </div>
              <Link
                href="/dashboard/projects"
                className="inline-flex items-center gap-1 rounded text-xs font-medium text-accent hover:underline"
              >
                All projects
                <ArrowUpRight className="size-3" aria-hidden />
              </Link>
            </CardHeader>

            {data.recentProjects.length === 0 ? (
              <CardContent>
                <EmptyState
                  icon={FolderPlus}
                  title="No projects yet"
                  description="Create a project to hold your script, storyboard, characters and render settings."
                  action={
                    <Link href="/dashboard/projects?new=1" className={buttonVariants({ size: "sm" })}>
                      <Plus className="size-3.5" aria-hidden />
                      Create your first project
                    </Link>
                  }
                  className="border-0 bg-transparent py-8"
                />
              </CardContent>
            ) : (
              <div className="divide-y divide-border border-t border-border">
                {data.recentProjects.map((project) => (
                  <Link
                    key={project.id}
                    href={`/dashboard/projects/${project.id}`}
                    className="group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-muted/50"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-[11px] font-semibold text-primary">
                      {getInitials(project.title, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-foreground group-hover:text-primary">
                        {project.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted">
                        <ProjectStatusBadge status={project.status} />
                        <span>{project._count.scenes} scenes</span>
                        <span aria-hidden>·</span>
                        <span>{project._count.characters} characters</span>
                      </div>
                    </div>
                    <span className="hidden shrink-0 text-right text-[11px] text-muted sm:block">
                      {formatDate(project.updatedAt)}
                    </span>
                    <ArrowRight
                      className="size-3.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle>Getting started</CardTitle>
                <CardDescription>Only real setup steps — nothing simulated.</CardDescription>
              </div>
              <Badge tone="neutral">
                {completedSteps}/{checklist.length} done
              </Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
                <div
                  className="h-full rounded-full bg-accent transition-[width]"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <ul className="space-y-2.5">
                {checklist.map((item) => {
                  const content = (
                    <>
                      {item.done ? (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                      ) : (
                        <Circle className="mt-0.5 size-4 shrink-0 text-border-strong" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "text-[13px] font-medium",
                              item.done ? "text-foreground" : "text-muted",
                            )}
                          >
                            {item.label}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                          {item.hint}
                        </span>
                      </span>
                      {item.href && !item.done ? (
                        <ArrowRight className="mt-1 size-3.5 shrink-0 text-muted" aria-hidden />
                      ) : null}
                    </>
                  );

                  return (
                    <li key={item.label}>
                      {item.href ? (
                        <Link
                          href={item.href}
                          className="flex gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-surface-muted/60 focus-visible:ring-2 focus-visible:ring-ring/40"
                        >
                          {content}
                        </Link>
                      ) : (
                        <div className="flex gap-2.5 p-1.5">{content}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle>Studio readiness</CardTitle>
                <CardDescription>Configuration, not promises.</CardDescription>
              </div>
              <Link
                href="/dashboard/settings#providers"
                className="rounded p-1 text-muted hover:bg-surface-muted hover:text-foreground"
                aria-label="Open provider settings"
              >
                <Settings className="size-3.5" aria-hidden />
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              <ul className="space-y-2">
                {mockProviders.map((provider) => {
                  const Icon = PROVIDER_ICONS[provider.kind] ?? Sparkles;
                  return (
                    <li
                      key={provider.kind}
                      className="flex items-center gap-2.5 rounded-lg border border-border px-2.5 py-2"
                    >
                      <Icon className="size-3.5 shrink-0 text-muted" aria-hidden />
                      <span className="flex-1 text-xs text-foreground capitalize">{provider.kind}</span>
                      <Badge tone="warning">Mock</Badge>
                    </li>
                  );
                })}
              </ul>

              <div className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2.5">
                <p className="text-[11px] text-muted">
                  Real connectors active:{" "}
                  <span className="font-medium text-foreground">{activeRealProviders}</span> of{" "}
                  {realProviders.length} planned. Configure them only when you choose.
                </p>
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs text-muted">
                    <Terminal className="size-3.5" aria-hidden />
                    FFmpeg
                  </span>
                  <Badge tone={engine.ready ? "success" : "warning"}>
                    {engine.ready ? "Detected" : "Not found"}
                  </Badge>
                </div>
                {ffmpeg?.version ? (
                  <p className="text-[11px] text-muted">Version {ffmpeg.version}</p>
                ) : (
                  <p className="text-[11px] leading-relaxed text-muted">
                    Install FFmpeg or set FFMPEG_PATH. The Phase 5 worker renders server-side; a
                    missing binary fails the job instead of faking a video.
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="flex items-center gap-2 text-xs text-muted">
                    <Database className="size-3.5" aria-hidden />
                    Database
                  </span>
                  <Badge tone="success">Connected</Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs text-muted">
                    <HardDrive className="size-3.5" aria-hidden />
                    Storage
                  </span>
                  <Badge tone="neutral">Local</Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Usage this month</CardTitle>
              <CardDescription>Tracked per provider, per user.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  {data.usageUnits}
                </span>
                <span className="text-xs text-muted">units</span>
              </div>
              <p className="mt-1 text-[11px] text-muted">
                {data.usageEvents} logged event{data.usageEvents === 1 ? "" : "s"} this month.
              </p>
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-border bg-surface-muted/50 px-3 py-2.5">
                <Info className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden />
                <p className="text-[11px] leading-relaxed text-muted">
                  Mock providers are free and do not call paid APIs. Monthly quotas are enforced per
                  plan — see your{" "}
                  <Link href="/dashboard/billing" className="font-medium text-accent underline underline-offset-2">
                    plan &amp; usage
                  </Link>
                  .
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="flex flex-col items-start justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-[11px] text-muted sm:flex-row sm:items-center">
        <span className="flex items-center gap-2">
          <Info className="size-3.5" aria-hidden />
          Everything on this page is read from your database — no placeholder metrics.
        </span>
        <Link href="/dashboard/projects" className="font-medium text-accent hover:underline">
          Manage projects
        </Link>
      </div>
    </div>
  );
}
