import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  await getCurrentUser();
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
          Account recovery
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Choose a new password</h1>
        <p className="text-sm leading-relaxed text-muted">
          For safety, all existing sessions are signed out once the password changes.
        </p>
      </div>
      <ResetPasswordForm token={token} />
    </div>
  );
}
