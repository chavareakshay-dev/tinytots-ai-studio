"use client";

import { useActionState, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { ActionState } from "@tinytots/shared";
import { SUPPORTED_LANGUAGES, TARGET_AGE_GROUPS } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { createProjectAction } from "../actions";

export function CreateProjectDialog({
  open,
  onOpenChange,
  onClosed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed?: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    createProjectAction,
    null,
  );
  const [title, setTitle] = useState("");
  const errors = state?.ok === false ? state.fieldErrors : undefined;

  useEffect(() => {
    if (!open) {
      setTitle("");
    }
  }, [open]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) onClosed?.();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Create a project</DialogTitle>
          <DialogDescription>
            A project holds one story: its script, scenes, characters, audio and render settings.
            You can change everything later.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-4" noValidate>
          {state?.ok === false && state.message ? (
            <Alert tone="danger">{state.message}</Alert>
          ) : null}

          <Field
            label="Title"
            htmlFor="project-title"
            error={errors?.title}
            hint={`${title.length}/120 characters`}
          >
            <Input
              id="project-title"
              name="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="The Little Cloud Who Could"
              maxLength={120}
              autoFocus
              aria-invalid={Boolean(errors?.title)}
              required
            />
          </Field>

          <Field
            label="Description"
            htmlFor="project-description"
            error={errors?.description}
            hint="Optional — a quick note for your future self."
          >
            <Textarea
              id="project-description"
              name="description"
              placeholder="A gentle story about trying again, for ages 5–7."
              maxLength={2000}
              className="min-h-20"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Language" htmlFor="project-language">
              <Select id="project-language" name="language" defaultValue="en">
                {SUPPORTED_LANGUAGES.map((language) => (
                  <option key={language.code} value={language.code}>
                    {language.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Target age" htmlFor="project-age" hint="Optional">
              <Select id="project-age" name="targetAge" defaultValue="">
                <option value="">Not set</option>
                {TARGET_AGE_GROUPS.map((group) => (
                  <option key={group} value={group}>
                    Ages {group}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <DialogFooter>
            <Button type="button" intent="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              <Plus className="size-4" aria-hidden />
              {pending ? "Creating…" : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
