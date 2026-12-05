"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import type { ActionState } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { updateProfileAction } from "../actions";

const TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Australia/Sydney",
];

const LOCALES = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "pt", label: "Portuguese" },
];

export function ProfileForm({
  profile,
}: {
  profile: { name: string; email: string; bio: string | null; timezone: string; locale: string };
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    updateProfileAction,
    null,
  );
  const errors = state?.ok === false ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state?.ok) {
      toast({ title: "Profile saved", description: state.message, tone: "success" });
      router.refresh();
    }
  }, [state, toast, router]);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
      {state?.ok === false && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="profile-name" error={errors?.name}>
          <Input
            id="profile-name"
            name="name"
            defaultValue={profile.name}
            maxLength={80}
            aria-invalid={Boolean(errors?.name)}
            required
          />
        </Field>
        <Field label="Email" htmlFor="profile-email" hint="Email changes are not available yet.">
          <Input id="profile-email" value={profile.email} disabled readOnly />
        </Field>
      </div>

      <Field label="Bio" htmlFor="profile-bio" error={errors?.bio} hint="Optional, up to 500 characters.">
        <Textarea
          id="profile-bio"
          name="bio"
          defaultValue={profile.bio ?? ""}
          maxLength={500}
          className="min-h-20"
          placeholder="What kind of stories do you make?"
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Timezone" htmlFor="profile-timezone" hint="Used for scheduling in later phases.">
          <Select id="profile-timezone" name="timezone" defaultValue={profile.timezone}>
            {TIMEZONES.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Interface language" htmlFor="profile-locale">
          <Select id="profile-locale" name="locale" defaultValue={profile.locale}>
            {LOCALES.map((locale) => (
              <option key={locale.value} value={locale.value}>
                {locale.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="flex justify-end border-t border-border pt-4">
        <Button type="submit" disabled={pending}>
          <Save className="size-4" aria-hidden />
          {pending ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </form>
  );
}
