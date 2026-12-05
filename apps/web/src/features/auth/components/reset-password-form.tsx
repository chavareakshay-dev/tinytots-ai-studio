"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { ActionState } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { resetPasswordAction } from "../actions";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    resetPasswordAction,
    null,
  );
  const errors = state?.ok === false ? state.fieldErrors : undefined;

  if (!token) {
    return (
      <div className="space-y-4">
        <Alert tone="warning" title="Missing reset token">
          This page needs a valid reset link. Request a new one to continue.
        </Alert>
        <Link href="/forgot-password" className={buttonVariants({ className: "w-full" })}>
          Request a new link
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="token" value={token} />

      {state?.ok === false && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}
      {state?.ok === false && !state.message ? (
        <Alert tone="danger">Please fix the highlighted fields.</Alert>
      ) : null}

      <Field
        label="New password"
        htmlFor="password"
        error={errors?.password}
        hint="At least 10 characters, including a letter and a number."
      >
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          placeholder="Choose a new password"
          aria-invalid={Boolean(errors?.password)}
          required
        />
      </Field>

      <Field label="Confirm new password" htmlFor="confirmPassword" error={errors?.confirmPassword}>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Repeat the new password"
          aria-invalid={Boolean(errors?.confirmPassword)}
          required
        />
      </Field>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Updating password…" : "Set new password"}
      </Button>

      <p className="text-center text-[13px] text-muted">
        <Link
          href="/login"
          className="rounded font-medium text-accent hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
