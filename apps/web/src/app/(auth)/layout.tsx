import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { SceneArt } from "@/components/brand/scene-art";

const POINTS = [
  "Run locally with SQLite and mock providers — no paid APIs required.",
  "Every provider is replaceable; secrets stay on the server.",
  "Installable PWA with light and dark themes.",
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden flex-col justify-between border-r border-border bg-surface-muted p-10 lg:flex">
        <Logo />

        <div className="max-w-md space-y-6">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
            Zero-budget first
          </p>
          <h1 className="text-3xl leading-tight font-semibold tracking-tight text-foreground">
            A calmer studio for animated stories.
          </h1>
          <p className="text-sm leading-relaxed text-muted">
            Write, storyboard and assemble your next kids&apos; animation — with a clear view of
            what is real, what is mocked, and what comes next.
          </p>

          <ul className="space-y-2.5">
            {POINTS.map((point) => (
              <li key={point} className="flex gap-2.5 text-[13px] leading-relaxed text-muted">
                <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                  <Check className="size-2.5" aria-hidden />
                </span>
                {point}
              </li>
            ))}
          </ul>

          <SceneArt variant="meadow" className="aspect-[16/8] border border-border shadow-card" />
        </div>

        <p className="text-xs text-muted">TinyTots AI Studio · Script studio</p>
      </aside>

      <main className="flex min-h-dvh flex-col px-5 py-6 sm:px-8">
        <div className="flex items-center justify-between lg:hidden">
          <Logo />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Home
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center py-10 sm:py-14">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-muted">
          <span>Local-first · Open stack</span>
          <Link href="/" className="hover:text-foreground">
            Back to home
          </Link>
        </div>
      </main>
    </div>
  );
}
