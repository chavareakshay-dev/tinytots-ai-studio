import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";

export const metadata: Metadata = { title: "Reset password" };

export default async function ForgotPasswordPage() {
  const user = await getCurrentUser();

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
          Account recovery
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Forgot your password?</h1>
        <p className="text-sm leading-relaxed text-muted">
          Enter the email on your account and we will prepare a single-use reset link.
        </p>
      </div>

      {user ? (
        <p className="rounded-lg border border-border bg-surface-muted px-3.5 py-3 text-xs text-muted">
          You are already signed in as <span className="font-medium text-foreground">{user.email}</span>.{" "}
          <Link href="/dashboard/settings" className="font-medium text-accent hover:underline">
            Change your password in settings
          </Link>
          .
        </p>
      ) : null}

      <ForgotPasswordForm />
    </div>
  );
}
