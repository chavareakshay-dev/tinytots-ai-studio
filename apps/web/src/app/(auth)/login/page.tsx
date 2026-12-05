import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeRedirectPath } from "@tinytots/shared";
import { getCurrentUser } from "@/lib/auth/session";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string; reason?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  const params = await searchParams;
  const next = safeRedirectPath(params.next);
  const notice =
    params.reset === "success"
      ? "Password updated. Sign in with your new password."
      : params.reason === "auth"
        ? "Please sign in to continue."
        : undefined;

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
          Welcome back
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Sign in to your studio</h1>
        <p className="text-sm leading-relaxed text-muted">
          Pick up where you left off. Your projects are private to your account.
        </p>
      </div>
      <LoginForm next={next} notice={notice} />
    </div>
  );
}
