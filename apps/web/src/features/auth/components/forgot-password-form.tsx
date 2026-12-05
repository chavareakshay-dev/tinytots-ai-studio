"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { ActionState } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { forgotPasswordAction } from "../actions";

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    forgotPasswordAction,
    null,
  );
  const errors = state?.ok === false ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state?.ok === true && state.message ? (
        <Alert tone="success" title="Request received">
          {state.message}
          {state.devResetUrl ? (
            <span className="mt-2 block space-y-2">
              <span className="block text-xs font-medium text-warning">
                Development mode — no email provider is configured. Use this one-time link:
              </span>
              <Link
                href={state.devResetUrl}
                className="block truncate rounded bg-surface px-2 py-1.5 font-mono text-[11px] text-accent underline"
              >
                {state.devResetUrl}
              </Link>
            </span>
          ) : null}
        </Alert>
      ) : null}

      {state?.ok === false && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}

      <Field
        label="Email"
        htmlFor="email"
        error={errors?.email}
        hint="We will generate a single-use reset link that expires in 30 minutes."
      >
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@studio.com"
          aria-invalid={Boolean(errors?.email)}
          required
        />
      </Field>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Preparing link…" : "Send reset link"}
      </Button>

      <p className="text-center text-[13px] text-muted">
        Remembered it?{" "}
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
