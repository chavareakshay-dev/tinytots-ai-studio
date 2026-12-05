"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { ActionState } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { loginAction } from "../actions";

export function LoginForm({ next, notice }: { next: string; notice?: string }) {
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    loginAction,
    null,
  );
  const errors = state?.ok === false ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />

      {notice ? <Alert tone="info">{notice}</Alert> : null}
      {state?.ok === false && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}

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

      <Field label="Password" htmlFor="password" error={errors?.password}>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          placeholder="Your password"
          aria-invalid={Boolean(errors?.password)}
          required
        />
      </Field>

      <div className="flex items-center justify-end">
        <Link
          href="/forgot-password"
          className="rounded text-xs font-medium text-accent hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          Forgot password?
        </Link>
      </div>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>

      <p className="text-center text-[13px] text-muted">
        New to TinyTots?{" "}
        <Link
          href="/register"
          className="rounded font-medium text-accent hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
