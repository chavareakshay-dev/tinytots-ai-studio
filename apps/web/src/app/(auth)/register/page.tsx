import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { RegisterForm } from "@/features/auth/components/register-form";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
          Get started
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Create your studio account
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Free to run locally. No credit card and no paid AI subscription required.
        </p>
      </div>
      <RegisterForm />
      <p className="text-center text-[11px] leading-relaxed text-muted">
        By creating an account you agree to keep generated content appropriate for your target
        audience. Everything is stored in your local database.
      </p>
    </div>
  );
}
