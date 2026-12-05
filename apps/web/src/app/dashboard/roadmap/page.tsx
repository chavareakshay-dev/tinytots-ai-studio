import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, CircleDashed, Info, Lock, Sparkles } from "lucide-react";
import { getProviderStatuses, getVideoEngineStatus } from "@/lib/system";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Roadmap" };
export const dynamic = "force-dynamic";

const PHASES = [
  {
    phase: 1,
    title: "Foundation",
    status: "Shipped" as const,
    summary:
      "Authentication, database, responsive dashboard, project management, admin roles, PWA and the provider abstraction.",
    deliverables: [
      "Email/password auth with hashed, revocable sessions",
      "SQLite + Prisma schema for the full media pipeline",
      "Design system with light/dark modes",
      "Projects: create, edit, duplicate, soft delete",
      "Admin: roles and suspension",
      "PWA manifest, service worker and offline page",
      "Testing, linting and documentation",
    ],
    anchors: [],
  },
  {
    phase: 2,
    title: "Script & storyboard",
    status: "Shipped" as const,
    summary:
      "Script editor with autosave, mock/Gemini/Ollama script generation, scene splitting and per-scene editing.",
    deliverables: [
      "Script editor with autosave and word count",
      "AI script generation through the provider interface",
      "Storyboard with narration and visual prompts",
      "Duration, camera and animation notes per scene",
      "Scene add, reorder and delete",
      "Provider usage logging and labelled mock output",
    ],
    anchors: [
      { id: "script", label: "Script editor" },
      { id: "storyboard", label: "Storyboard" },
    ],
  },
  {
    phase: 3,
    title: "Characters & images",
    status: "Shipped" as const,
    summary:
      "Character library with local references, scene image generation and version history, plus an optional local ComfyUI connector.",
    deliverables: [
      "Character library with descriptions, appearance and reference uploads",
      "Scene image generation and regeneration with version history",
      "Selected-image workflow and studio-wide image gallery",
      "Upload size/type validation and owner-only media delivery",
      "Mock placeholders by default; optional local ComfyUI connector",
    ],
    anchors: [
      { id: "characters", label: "Characters" },
      { id: "images", label: "Images" },
    ],
  },
  {
    phase: 4,
    title: "Audio & animation",
    status: "Shipped" as const,
    summary:
      "Local narration with per-character voices, an original music/SFX library, a read-only timeline preview and an animation provider interface.",
    deliverables: [
      "Optional local Piper TTS connector with per-character voice assignment",
      "Labelled mock narration tones for development and timing previews",
      "Original locally synthesised music and sound effects",
      "Read-only timeline with scene previews and audio playback",
      "Animation provider interface with clearly-labelled mock plans",
    ],
    anchors: [
      { id: "voice", label: "Voice studio" },
      { id: "editor", label: "Timeline" },
    ],
  },
  {
    phase: 5,
    title: "Video engine",
    status: "In review" as const,
    summary:
      "A durable Node worker drives FFmpeg to stitch scenes, mix audio, burn subtitles and export MP4.",
    deliverables: [
      "Background worker with conditional claiming and stale-job recovery",
      "FFmpeg scene clips, concat and AAC audio assembly",
      "720p and 1080p MP4 exports with subtitle burn-in",
      "First music track mixed under narration",
      "Progress, cancel, retry and owner-only download",
    ],
    anchors: [{ id: "render", label: "Render pipeline" }],
  },
  {
    phase: 6,
    title: "SaaS preparation",
    status: "Planned" as const,
    summary:
      "Usage limits, billing-ready architecture, cloud deployment and operational dashboards.",
    deliverables: [
      "Usage quotas and enforcement",
      "Billing-ready subscription model",
      "PostgreSQL / Supabase deployment",
      "Audit and admin analytics",
    ],
    anchors: [],
  },
];

export default async function RoadmapPage() {
  const [providers, engine] = await Promise.all([
    Promise.resolve(getProviderStatuses()),
    getVideoEngineStatus(),
  ]);

  const activeRealProviders = providers.filter(
    (provider) => !provider.isMock && provider.availability === "available",
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Product</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Roadmap
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] text-muted">
            A feature is only marked complete when it works and its tests pass. Mock providers stay
            available for development at every phase.
          </p>
        </div>
        <Link href="/dashboard/projects" className={buttonVariants({ intent: "secondary", size: "sm" })}>
          Go to projects
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      <Alert tone="info" title="Current state: Phase 5 — Render &amp; export">
        The durable render worker, FFmpeg pipeline, MP4 download, progress, cancel and retry are
        implemented and awaiting review. Rendering runs server-side and survives page reloads. Mock
        stills render as colour cards, and a missing FFmpeg fails the job instead of faking a video.{" "}
        {providers.filter((provider) => provider.isMock).length} mock providers are available.
      </Alert>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          {PHASES.map((phase) => {
            const complete = phase.status === "Shipped" || phase.status === "In review";
            return (
              <Card
                key={phase.phase}
                id={`phase-${phase.phase}`}
                className={cn("scroll-mt-20", phase.status === "Shipped" && "border-success/30")}
              >
                <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold",
                        complete ? "bg-success-soft text-success" : "bg-surface-muted text-muted",
                      )}
                    >
                      {String(phase.phase).padStart(2, "0")}
                    </span>
                    <div>
                      <CardTitle className="text-[15px]">{phase.title}</CardTitle>
                      <CardDescription className="mt-0.5 max-w-xl">{phase.summary}</CardDescription>
                    </div>
                  </div>
                  <Badge
                    tone={
                      phase.status === "Shipped"
                        ? "success"
                        : phase.status === "In review"
                          ? "primary"
                          : "outline"
                    }
                  >
                    {complete ? (
                      <CheckCircle2 className="size-3" aria-hidden />
                    ) : (
                      <CircleDashed className="size-3" aria-hidden />
                    )}
                    {phase.status}
                  </Badge>
                </CardHeader>
                <CardContent>
                  <ul className="grid gap-1.5 text-[11px] leading-relaxed text-muted sm:grid-cols-2">
                    {phase.deliverables.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span
                          className={cn(
                            "mt-1.5 size-1 shrink-0 rounded-full",
                            complete ? "bg-success" : "bg-border-strong",
                          )}
                          aria-hidden
                        />
                        {item}
                      </li>
                    ))}
                  </ul>

                  {phase.anchors.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                      {phase.anchors.map((anchor) => (
                        <span
                          key={anchor.id}
                          id={anchor.id}
                          className="inline-flex scroll-mt-20 items-center gap-1 rounded-full border border-border px-2 py-1 text-[10px] text-muted"
                        >
                          <Lock className="size-2.5" aria-hidden />
                          {anchor.label}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>What Phase 5 does</CardTitle>
              <CardDescription>Real, tested functionality only.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-[11px] leading-relaxed text-muted">
              <p>· Queues renders that a background worker claims and completes.</p>
              <p>· Renders each scene with its still, narration and duration.</p>
              <p>· Concatenates scenes and mixes the first music track.</p>
              <p>· Burns narration subtitles and exports 720p or 1080p MP4.</p>
              <p>· Streams progress, cancels running jobs and retries failures.</p>
              <p>· Recovers jobs left behind by a restarted worker.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>What it does not do</CardTitle>
              <CardDescription>Honest limits for this version.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-[11px] leading-relaxed text-muted">
              <p>· It does not generate real animation or video clips.</p>
              <p>· It renders mock stills as colour cards, not AI art.</p>
              <p>· It does not place sound effects on the timeline yet.</p>
              <p>· It does not resume a retry from the last completed step.</p>
              <p>· It calls a real provider only when you configure one.</p>
              <p>· It does not include billing or paid plans.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Environment readiness</CardTitle>
              <CardDescription>Checked live on this server.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 text-muted">
                  <Sparkles className="size-3.5" aria-hidden />
                  Mock providers
                </span>
                <Badge tone="success">
                  {providers.filter((provider) => provider.isMock).length} available
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 text-muted">
                  <Info className="size-3.5" aria-hidden />
                  Real providers active
                </span>
                <Badge tone={activeRealProviders > 0 ? "success" : "neutral"}>
                  {activeRealProviders} configured
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 text-muted">FFmpeg</span>
                <Badge tone={engine.ready ? "success" : "warning"}>
                  {engine.ready ? "Ready to render" : "Not installed"}
                </Badge>
              </div>
              <p className="border-t border-border pt-2 text-[11px] leading-relaxed text-muted">
                {engine.hint}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
