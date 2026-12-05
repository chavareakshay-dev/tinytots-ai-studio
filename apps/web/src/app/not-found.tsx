import Link from "next/link";
import { Compass } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center border-b border-border px-4 sm:px-6">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="w-full max-w-md text-center">
          <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-primary">404</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
            This page is not in the storyboard
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            The link may be outdated, or the project may have been removed.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Link href="/dashboard" className={buttonVariants()}>
              <Compass className="size-4" aria-hidden />
              Go to dashboard
            </Link>
            <Link href="/" className={buttonVariants({ intent: "secondary" })}>
              Back to home
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
