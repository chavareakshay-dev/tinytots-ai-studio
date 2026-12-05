"use client";

import { useActionState, useEffect } from "react";
import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import type { ActionState } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { useToast } from "@/components/ui/toast";
import { changePasswordAction, signOutOtherSessionsAction } from "../actions";

export function PasswordForm() {
  const { toast } = useToast();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    changePasswordAction,
    null,
  );
  const errors = state?.ok === false ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state?.ok) {
      toast({ title: "Password updated", description: state.message, tone: "success" });
    }
  }, [state, toast]);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
      {state?.ok === false && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}

      <Field
        label="Current password"
        htmlFor="currentPassword"
        error={errors?.currentPassword}
      >
        <PasswordInput
          id="currentPassword"
          name="currentPassword"
          autoComplete="current-password"
          aria-invalid={Boolean(errors?.currentPassword)}
          required
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="New password"
          htmlFor="newPassword"
          error={errors?.password}
          hint="At least 10 characters, with a letter and a number."
        >
          <PasswordInput
            id="newPassword"
            name="password"
            autoComplete="new-password"
            aria-invalid={Boolean(errors?.password)}
            required
          />
        </Field>
        <Field label="Confirm new password" htmlFor="confirmNewPassword" error={errors?.confirmPassword}>
          <PasswordInput
            id="confirmNewPassword"
            name="confirmPassword"
            autoComplete="new-password"
            aria-invalid={Boolean(errors?.confirmPassword)}
            required
          />
        </Field>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          <KeyRound className="size-4" aria-hidden />
          {pending ? "Updating…" : "Update password"}
        </Button>
      </div>
    </form>
  );
}

export function SignOutOtherSessions() {
  const { toast } = useToast();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    signOutOtherSessionsAction,
    null,
  );

  useEffect(() => {
    if (state?.ok) {
      toast({ title: "Sessions revoked", description: state.message, tone: "success" });
    } else if (state?.ok === false && state.message) {
      toast({ title: "Could not revoke sessions", description: state.message, tone: "error" });
    }
  }, [state, toast]);

  return (
    <form action={formAction} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
        Signed-in sessions are stored hashed in the database. Revoke all but this one if you used a
        shared device.
      </p>
      <Button type="submit" intent="secondary" size="sm" disabled={pending}>
        <LogOut className="size-3.5" aria-hidden />
        {pending ? "Revoking…" : "Sign out other sessions"}
      </Button>
    </form>
  );
}
