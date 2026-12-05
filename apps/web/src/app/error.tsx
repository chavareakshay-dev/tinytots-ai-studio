"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] Unhandled error", error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center border-b border-border px-4 sm:px-6">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6 text-center shadow-card">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-danger-soft text-danger">
            <TriangleAlert className="size-5" aria-hidden />
          </div>
          <h1 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
            Something went wrong
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
            The page could not be loaded. Your data is safe. Try again, or return to the dashboard.
          </p>
          {error.digest ? (
            <p className="mt-2 font-mono text-[10px] text-muted">Reference: {error.digest}</p>
          ) : null}
          <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
            <Button onClick={reset}>
              <RefreshCw className="size-4" aria-hidden />
              Try again
            </Button>
            <Link href="/dashboard" className={buttonVariants({ intent: "secondary" })}>
              Go to dashboard
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
