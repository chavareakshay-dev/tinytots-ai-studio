"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import {
  ASPECT_RATIOS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  RESOLUTIONS,
  SUPPORTED_LANGUAGES,
  TARGET_AGE_GROUPS,
  type ActionState,
} from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { updateProjectAction } from "../actions";

export type EditableProject = {
  id: string;
  title: string;
  description: string | null;
  language: string;
  targetAge: string | null;
  aspectRatio: string;
  resolution: string;
  status: string;
};

export function ProjectSettingsForm({ project }: { project: EditableProject }) {
  const router = useRouter();
  const { toast } = useToast();
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    updateProjectAction,
    null,
  );
  const errors = state?.ok === false ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state?.ok) {
      toast({ title: "Saved", description: state.message, tone: "success" });
      router.refresh();
    }
  }, [state, toast, router]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Project settings</CardTitle>
        <CardDescription>
          Language, audience and export defaults are stored now and used by later phases.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4" noValidate>
          <input type="hidden" name="projectId" value={project.id} />

          {state?.ok && state.message ? (
            <Alert tone="success">{state.message}</Alert>
          ) : null}
          {state?.ok === false && state.message ? (
            <Alert tone="danger">{state.message}</Alert>
          ) : null}

          <Field label="Title" htmlFor="title" error={errors?.title}>
            <Input
              id="title"
              name="title"
              defaultValue={project.title}
              maxLength={120}
              aria-invalid={Boolean(errors?.title)}
              required
            />
          </Field>

          <Field label="Description" htmlFor="description" error={errors?.description}>
            <Textarea
              id="description"
              name="description"
              defaultValue={project.description ?? ""}
              maxLength={2000}
              className="min-h-20"
              placeholder="A short note about this story."
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Language" htmlFor="language">
              <Select id="language" name="language" defaultValue={project.language}>
                {SUPPORTED_LANGUAGES.map((language) => (
                  <option key={language.code} value={language.code}>
                    {language.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Target age" htmlFor="targetAge">
              <Select id="targetAge" name="targetAge" defaultValue={project.targetAge ?? ""}>
                <option value="">Not set</option>
                {TARGET_AGE_GROUPS.map((group) => (
                  <option key={group} value={group}>
                    Ages {group}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Aspect ratio" htmlFor="aspectRatio">
              <Select id="aspectRatio" name="aspectRatio" defaultValue={project.aspectRatio}>
                {ASPECT_RATIOS.map((ratio) => (
                  <option key={ratio} value={ratio}>
                    {ratio}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Resolution" htmlFor="resolution" hint="720p and 1080p are supported by the planned engine.">
              <Select id="resolution" name="resolution" defaultValue={project.resolution}>
                {RESOLUTIONS.map((resolution) => (
                  <option key={resolution} value={resolution}>
                    {resolution}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Status" htmlFor="status" hint="Archiving keeps the project and its history.">
            <Select id="status" name="status" defaultValue={project.status}>
              {PROJECT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PROJECT_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          </Field>

          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <Button type="submit" disabled={pending}>
              <Save className="size-4" aria-hidden />
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
