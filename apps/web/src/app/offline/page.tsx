import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center border-b border-border px-4 sm:px-6">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="w-full max-w-md text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-warning-soft text-warning">
            <WifiOff className="size-5" aria-hidden />
          </div>
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-foreground">
            You are offline
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
            The studio needs a connection for your projects and account. Reconnect and try again —
            the app will not show cached private pages.
          </p>
          <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
            <Link href="/" className={buttonVariants({ intent: "secondary" })}>
              Try the home page
            </Link>
            <Link href="/dashboard" className={buttonVariants()}>
              Retry dashboard
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
