import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  BadgeCheck,
  Check,
  Clapperboard,
  CloudOff,
  Code2,
  Film,
  FolderKanban,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Mic2,
  MonitorSmartphone,
  MousePointerClick,
  PenLine,
  Play,
  ShieldCheck,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getProviderStatuses } from "@/lib/system";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";
import { SceneArt } from "@/components/brand/scene-art";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";

const FEATURES: Array<{ icon: LucideIcon; title: string; body: string }> = [
  {
    icon: PenLine,
    title: "Script to storyboard",
    body: "Turn a one-line idea into scenes with narration, visual prompts, camera notes and timings — editable scene by scene.",
  },
  {
    icon: Users,
    title: "Character studio",
    body: "Keep reusable character references so your cast stays consistent from the first frame to the last.",
  },
  {
    icon: ImageIcon,
    title: "Local image generation",
    body: "A provider interface for local models such as ComfyUI, with clearly-labelled mock output for development.",
  },
  {
    icon: Mic2,
    title: "Narration & music",
    body: "Per-character voices, local narration takes, a music and SFX library, and animation plans on a read-only timeline.",
  },
  {
    icon: Film,
    title: "FFmpeg rendering",
    body: "Stitch scenes, mix audio and burn subtitles into an MP4 on a durable Node worker — not a browser tab.",
  },
  {
    icon: ShieldCheck,
    title: "Yours by default",
    body: "SQLite locally, server-side secrets, user-isolated projects and a schema ready for PostgreSQL.",
  },
];

const WORKFLOW = [
  { step: "01", title: "Write or generate a script", body: "Start from your own text or a mock/real script provider.", icon: PenLine, phase: null },
  { step: "02", title: "Split into scenes", body: "Every scene gets narration, a visual prompt and a duration.", icon: Layers, phase: null },
  { step: "03", title: "Cast your characters", body: "Reuse descriptions and reference images across projects.", icon: Users, phase: null },
  { step: "04", title: "Generate the visuals", body: "Text-to-image through a swappable local provider.", icon: Wand2, phase: null },
  { step: "05", title: "Add voice & sound", body: "Narration, background music and subtle effects.", icon: AudioLines, phase: null },
  { step: "06", title: "Render the MP4", body: "A background worker assembles and exports the final cut.", icon: Clapperboard, phase: null },
];

const SHIPPED = [
  "Email/password authentication with hashed sessions",
  "Responsive dashboard, projects and settings",
  "Project create, edit, duplicate and delete",
  "Script editor with autosave and AI generation",
  "Storyboard scenes with narration, camera and timing",
  "Character library with local reference images",
  "Scene image generation with version history",
  "Per-character voice assignment with local narration takes",
  "Original music and SFX library attached per project",
  "Animation provider interface with clearly-labelled mock plans",
  "Read-only timeline with scene previews and audio playback",
  "Durable background worker with FFmpeg MP4 export",
  "720p and 1080p renders with subtitle burn-in and music mixing",
  "Render progress, cancel, retry and stale-job recovery",
  "Owner-only MP4 download and scratch storage cleanup",
  "Admin user management with roles",
  "SQLite + Prisma schema for the full pipeline",
  "Provider interfaces, labelled mocks, Gemini/Ollama script connectors",
  "Installable PWA, light and dark themes",
  "Vitest, Playwright, ESLint and type checks",
  "Per-plan usage quotas with server-side enforcement",
  "Self-hosted billing/subscription layer and plan picker",
  "Audit trail, admin analytics and backup helper",
];

const NEXT_UP = [
  "Phase 7 — polish and scale; a hosted payment integration is not built",
];

function providerTone(availability: string): "success" | "warning" | "neutral" {
  if (availability === "available") return "success";
  if (availability === "unavailable") return "warning";
  return "neutral";
}

function providerLabel(isMock: boolean, availability: string): string {
  if (isMock) return "Mock only";
  if (availability === "available") return "Available";
  if (availability === "unavailable") return "Not active";
  return "Not configured";
}

export default async function LandingPage() {
  const [user, providers] = await Promise.all([getCurrentUser(), Promise.resolve(getProviderStatuses())]);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />

          <nav className="hidden items-center gap-7 text-[13px] text-muted md:flex" aria-label="Sections">
            <a href="#features" className="transition-colors hover:text-foreground">Features</a>
            <a href="#workflow" className="transition-colors hover:text-foreground">Workflow</a>
            <a href="#providers" className="transition-colors hover:text-foreground">Providers</a>
            <a href="#roadmap" className="transition-colors hover:text-foreground">Roadmap</a>
          </nav>

          <div className="flex items-center gap-1.5">
            <ThemeToggle className="hidden sm:inline-flex" />
            {user ? (
              <Link href="/dashboard" className={buttonVariants({ size: "sm" })}>
                Open studio
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            ) : (
              <>
                <Link href="/login" className={buttonVariants({ intent: "ghost", size: "sm" })}>
                  Sign in
                </Link>
                <Link href="/register" className={buttonVariants({ size: "sm" })}>
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-dots opacity-40 [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]"
          />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.02fr_1fr] lg:items-center lg:py-24">
            <div className="animate-enter space-y-7">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="primary" size="md">
                  <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                  Phase 5 · Render &amp; export ready
                </Badge>
                <Badge tone="outline" size="md">
                  Zero-budget first
                </Badge>
              </div>

              <div className="space-y-5">
                <h1 className="max-w-xl text-4xl leading-[1.05] font-semibold tracking-[-0.035em] text-foreground sm:text-5xl lg:text-[3.4rem]">
                  Turn your ideas into{" "}
                  <span className="relative whitespace-nowrap text-primary">
                    animated stories
                    <svg
                      aria-hidden
                      viewBox="0 0 220 12"
                      className="absolute -bottom-1 left-0 h-2.5 w-full text-primary/35"
                      preserveAspectRatio="none"
                    >
                      <path d="M2 8c48-6 118-7 216-3" stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" />
                    </svg>
                  </span>
                  .
                </h1>
                <p className="max-w-lg text-base leading-relaxed text-muted">
                  A production-minded studio for kids&apos; animation. Scripts, storyboards,
                  characters, scene images, narration and sound work today with labelled mock
                  providers; a durable FFmpeg worker exports the final MP4 server-side.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Link href={user ? "/dashboard" : "/register"} className={buttonVariants({ size: "lg" })}>
                  {user ? "Open your studio" : "Create your studio"}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <a href="#workflow" className={buttonVariants({ intent: "secondary", size: "lg" })}>
                  See how it works
                </a>
              </div>

              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
                {["No paid APIs required", "SQLite locally", "Installable PWA"].map((item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <Check className="size-3.5 text-accent" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            {/* Interface preview */}
            <div className="animate-enter-delayed relative">
              <div
                aria-hidden
                className="absolute -inset-3 rounded-3xl border border-border/70 bg-surface-muted/60"
              />
              <div className="relative rounded-xl border border-border bg-surface p-4 shadow-card">
                <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex size-6 items-center justify-center rounded-md bg-primary-soft text-primary">
                      <Sparkles className="size-3.5" aria-hidden />
                    </span>
                    <div className="leading-tight">
                      <p className="text-xs font-semibold text-foreground">Storyboard · Scene 01–03</p>
                      <p className="text-[10px] text-muted">Demo project · 3 scenes · 24s</p>
                    </div>
                  </div>
                  <Badge tone="warning">Mock preview</Badge>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    { art: "meadow" as const, label: "Meet the world" },
                    { art: "space" as const, label: "A small problem" },
                    { art: "ocean" as const, label: "Happy ending" },
                  ].map((scene, index) => (
                    <div key={scene.label} className="space-y-1.5">
                      <SceneArt
                        variant={scene.art}
                        className={cn("aspect-[4/3] border border-border", index === 0 && "ring-1 ring-primary/40")}
                      />
                      <div className="flex items-center gap-1 px-0.5">
                        <span className="text-[9px] font-semibold text-primary">
                          0{index + 1}
                        </span>
                        <span className="truncate text-[9px] text-muted">{scene.label}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3 rounded-lg border border-border bg-surface-muted/60 p-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5">
                      <AudioLines className="size-3 text-accent" aria-hidden />
                      <span className="text-[10px] font-medium text-foreground">Narration track</span>
                    </div>
                    <span className="text-[9px] text-muted">00:24</span>
                  </div>
                  <div className="mt-2 flex h-6 items-end gap-[3px]" aria-hidden>
                    {[6, 12, 9, 18, 14, 22, 11, 16, 8, 20, 13, 9, 17, 12, 21, 7, 15, 10, 19, 6, 13, 18, 8, 14, 11, 20, 9, 16].map(
                      (height, index) => (
                        <span
                          key={index}
                          className="flex-1 rounded-sm bg-accent/45"
                          style={{ height: `${height}px` }}
                        />
                      ),
                    )}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-3">
                  <p className="text-[10px] leading-relaxed text-muted">
                    Interface preview — no AI media was generated.
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[10px] font-medium text-muted">
                    <Play className="size-2.5" aria-hidden />
                    Preview
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Fact strip */}
        <section className="border-y border-border bg-surface/60">
          <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-border px-4 sm:px-6 lg:grid-cols-4">
            {[
              { icon: Code2, label: "Open stack", value: "Next.js · Prisma · FFmpeg" },
              { icon: CloudOff, label: "Local by default", value: "SQLite + file storage" },
              { icon: MonitorSmartphone, label: "Works everywhere", value: "Web · Android · iOS · Desktop" },
              { icon: KeyRound, label: "Secrets server-side", value: "Env-only, never in the DB" },
            ].map((item, index) => (
              <div
                key={item.label}
                className={cn(
                  "flex items-start gap-2.5 px-2 py-5 sm:px-5",
                  index > 1 && "border-t border-border lg:border-t-0",
                  index === 1 && "border-t border-border lg:border-t-0",
                  index === 1 && "border-l-0 sm:border-l",
                )}
              >
                <item.icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                <div>
                  <p className="text-[11px] font-medium text-foreground">{item.label}</p>
                  <p className="text-[11px] text-muted">{item.value}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">The studio</p>
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Everything a story needs, in one place.
            </h2>
            <p className="text-sm leading-relaxed text-muted">
              Modular by design. Each capability sits behind a provider interface, so the studio
              keeps working when you swap models, machines or hosting.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="group rounded-xl border border-border bg-surface p-5 transition-colors hover:border-border-strong"
              >
                <div className="flex size-9 items-center justify-center rounded-lg bg-surface-muted text-accent transition-colors group-hover:bg-accent-soft">
                  <feature.icon className="size-4.5" aria-hidden />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-foreground">{feature.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Workflow */}
        <section id="workflow" className="scroll-mt-20 border-y border-border bg-surface/50">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-2xl space-y-3">
                <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">Workflow</p>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  From a sentence to a finished cut.
                </h2>
              </div>
              <p className="max-w-sm text-[13px] leading-relaxed text-muted">
                Every step saves its own result, so a failed render can be retried without repeating
                completed work.
              </p>
            </div>

            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {WORKFLOW.map((item) => (
                <li key={item.step} className="relative rounded-xl border border-border bg-surface p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-primary">{item.step}</span>
                    <div className="flex items-center gap-1.5">
                      {item.phase ? <Badge tone="outline">{item.phase}</Badge> : null}
                      <item.icon className="size-4 text-muted" aria-hidden />
                    </div>
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-foreground">{item.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{item.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Providers */}
        <section id="providers" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
            <div className="space-y-4">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">Providers</p>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Honest about what is running.
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                Mock providers are available immediately and are clearly labelled everywhere. Real
                connectors stay inert until you configure them — no silent calls, no surprise bills.
              </p>
              <div className="rounded-lg border border-border bg-surface p-4">
                <p className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                  <BadgeCheck className="size-4 text-accent" aria-hidden />
                  Provider rules
                </p>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-muted">
                  <li>· API keys live in environment variables only.</li>
                  <li>· Mock output is never presented as real AI.</li>
                  <li>· Free-tier limits are your provider&apos;s, not unlimited.</li>
                </ul>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-card">
              <div className="hidden grid-cols-[1.4fr_0.8fr_0.9fr] border-b border-border bg-surface-muted/60 px-4 py-2.5 text-[10px] font-semibold tracking-wider text-muted uppercase sm:grid">
                <span>Provider</span>
                <span>Capability</span>
                <span className="text-right">Status</span>
              </div>
              <ul className="divide-y divide-border">
                {providers.map((provider) => (
                  <li
                    key={`${provider.kind}-${provider.id}`}
                    className="grid gap-2 px-4 py-3 sm:grid-cols-[1.4fr_0.8fr_0.9fr] sm:items-center"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          provider.availability === "available" ? "bg-success" : "bg-border-strong",
                        )}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-foreground">{provider.name}</p>
                        {provider.requiredEnv.length > 0 ? (
                          <p className="truncate font-mono text-[10px] text-muted">{provider.requiredEnv[0]}</p>
                        ) : (
                          <p className="text-[10px] text-muted">Deterministic placeholder</p>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] text-muted capitalize">{provider.kind}</span>
                    <div className="sm:text-right">
                      <Badge tone={providerTone(provider.availability)}>
                        {providerLabel(provider.isMock, provider.availability)}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="border-t border-border px-4 py-3 text-[11px] leading-relaxed text-muted">
                This list is generated from your current environment configuration.
              </div>
            </div>
          </div>
        </section>

        {/* Roadmap */}
        <section id="roadmap" className="scroll-mt-20 border-y border-border bg-surface/50">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-20 sm:px-6 lg:grid-cols-2">
            <div className="space-y-5">
              <div className="space-y-3">
                <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">Roadmap</p>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  Built in phases, tested before moving on.
                </h2>
                <p className="text-sm leading-relaxed text-muted">
                  Phases 1–4 are live: the foundation, the script studio, the character/image studio
                  and audio/animation. Later generation features are added only when they can be
                  tested end to end.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-surface p-5">
                <div className="flex items-center gap-2">
                  <Badge tone="success">Phases 1–4</Badge>
                  <span className="text-[13px] font-semibold text-foreground">
                    Shipped foundation, script, image &amp; audio studios
                  </span>
                </div>
                <ul className="mt-4 grid gap-2 text-[13px] text-muted">
                  {SHIPPED.map((item) => (
                    <li key={item} className="flex gap-2.5">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="space-y-4">
              {NEXT_UP.map((item, index) => (
                <div
                  key={item}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border border-border bg-surface p-4",
                    index === 0 && "border-accent/30 bg-accent-soft/40",
                  )}
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-[11px] font-semibold text-muted">
                    {index + 3}
                  </div>
                  <div>
                    <p className="text-[13px] font-medium text-foreground">{item}</p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {index === 0 ? "Next up — not started yet" : "Planned"}
                    </p>
                  </div>
                </div>
              ))}
              <div className="flex items-start gap-2.5 rounded-lg border border-warning/25 bg-warning-soft px-4 py-3 text-[11px] leading-relaxed text-muted">
                <MousePointerClick className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
                No feature is marked complete until its tests pass. Mock providers remain available
                for development at every phase.
              </div>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="relative overflow-hidden rounded-2xl border border-border bg-surface px-6 py-10 shadow-card sm:px-10 sm:py-12">
            <div
              aria-hidden
              className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-primary-soft blur-2xl"
            />
            <div className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
              <div className="max-w-xl space-y-2">
                <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                  Start with the foundation. Grow into the pipeline.
                </h2>
                <p className="text-sm leading-relaxed text-muted">
                  Create a project now, keep your data local, and add real AI providers only when
                  you are ready.
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                <Link href={user ? "/dashboard" : "/register"} className={buttonVariants({ size: "lg" })}>
                  {user ? "Open studio" : "Get started"}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link href="/login" className={buttonVariants({ intent: "secondary", size: "lg" })}>
                  Sign in
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <Logo />
            <p className="max-w-sm text-xs leading-relaxed text-muted">
              Turn your ideas into animated stories. A local-first, zero-budget-first studio for
              Tiny Tots Wonder World.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted">
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#providers" className="hover:text-foreground">Providers</a>
            <a href="#roadmap" className="hover:text-foreground">Roadmap</a>
            <Link href="/login" className="hover:text-foreground">Sign in</Link>
            <span className="text-muted/70">v1.0.0 · Phase 5</span>
          </div>
        </div>
        <div className="border-t border-border py-4">
          <p className="mx-auto flex max-w-6xl items-center gap-2 px-4 text-[11px] text-muted sm:px-6">
            <FolderKanban className="size-3.5" aria-hidden />
            Next.js · React · TypeScript · Tailwind · Prisma · FFmpeg · Mock-first AI
          </p>
        </div>
      </footer>
    </div>
  );
}
