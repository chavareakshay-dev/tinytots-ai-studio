"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { ActionState } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { registerAction } from "../actions";

export function RegisterForm() {
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    registerAction,
    null,
  );
  const errors = state?.ok === false ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state?.ok === false && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}

      <Field label="Name" htmlFor="name" error={errors?.name}>
        <Input
          id="name"
          name="name"
          autoComplete="name"
          placeholder="Your name"
          aria-invalid={Boolean(errors?.name)}
          required
        />
      </Field>

      <Field label="Email" htmlFor="email" error={errors?.email}>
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

      <Field
        label="Password"
        htmlFor="password"
        error={errors?.password}
        hint="At least 10 characters, including a letter and a number."
      >
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          placeholder="Choose a password"
          aria-invalid={Boolean(errors?.password)}
          required
        />
      </Field>

      <Field label="Confirm password" htmlFor="confirmPassword" error={errors?.confirmPassword}>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Repeat your password"
          aria-invalid={Boolean(errors?.confirmPassword)}
          required
        />
      </Field>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>

      <p className="text-center text-[13px] text-muted">
        Already have an account?{" "}
        <Link
          href="/login"
          className="rounded font-medium text-accent hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
