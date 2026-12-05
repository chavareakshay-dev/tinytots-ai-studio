"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { generateScriptAction, type ScriptActionState } from "../actions";

export type ScriptProviderView = {
  id: string;
  name: string;
  isMock: boolean;
  availability: "available" | "not_configured" | "unavailable";
  reason?: string;
};

const TONES = [
  { value: "warm and playful", label: "Warm and playful" },
  { value: "gentle and calm", label: "Gentle and calm" },
  { value: "funny and silly", label: "Funny and silly" },
  { value: "adventurous", label: "Adventurous" },
  { value: "educational", label: "Educational" },
] as const;

const DURATIONS = [30, 45, 60, 90] as const;

export function GenerateScriptDialog({
  projectId,
  provider,
  hasExistingContent,
  existingSceneCount,
}: {
  projectId: string;
  provider: ScriptProviderView;
  hasExistingContent: boolean;
  existingSceneCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ScriptActionState | null, FormData>(
    generateScriptAction,
    null,
  );
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    if (state?.ok) {
      toast({
        title: "Script generated",
        description: state.meta?.isMock
          ? "Mock scenes were saved and labelled as simulated."
          : state.message,
        tone: "success",
      });
      setOpen(false);
      router.refresh();
    }
  }, [state, router, toast]);

  const unavailable = provider.availability !== "available";
  const promptError = state?.fieldErrors?.prompt;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
      }}
    >
      <Button intent="primary" size="sm" onClick={() => setOpen(true)}>
        <Sparkles className="size-3.5" aria-hidden />
        Generate script
      </Button>

      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Generate a script &amp; storyboard</DialogTitle>
          <DialogDescription>
            Describe the story once. The provider returns scenes with narration, visual prompts and
            camera direction, and they are saved to this project.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-4">
          <input type="hidden" name="projectId" value={projectId} />

          {provider.isMock ? (
            <Alert tone="info" title="Mock provider — no AI model is called">
              The mock provider returns deterministic placeholder scenes. Every result is labelled
              <Badge tone="warning" className="mx-1">
                MOCK
              </Badge>
              so it can never be mistaken for real output.
            </Alert>
          ) : (
            <Alert tone="warning" title={`This sends your idea to ${provider.name}`}>
              Script generation leaves this server and is subject to that provider&apos;s terms and
              limits. Review the result before publishing.
            </Alert>
          )}

          {unavailable ? (
            <Alert tone="danger" title="The selected provider is not configured">
              {provider.reason ?? "Set the required environment variables, then restart the server."}
            </Alert>
          ) : null}

          {hasExistingContent ? (
            <Alert tone="warning" title="This replaces the current script">
              Generating again deletes the existing script and all {existingSceneCount} scene
              {existingSceneCount === 1 ? "" : "s"}. Export anything you want to keep first.
            </Alert>
          ) : null}

          <Field
            label="Story idea"
            htmlFor="prompt"
            error={promptError}
            hint="Who is it about, where does it happen, and what should the child learn?"
          >
            <Textarea
              id="prompt"
              name="prompt"
              required
              minLength={8}
              maxLength={2000}
              placeholder="A tiny turtle named Pip finds a paper map and learns to ask for help."
              className="min-h-28"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tone" htmlFor="tone">
              <Select id="tone" name="tone" defaultValue="warm and playful">
                {TONES.map((tone) => (
                  <option key={tone.value} value={tone.value}>
                    {tone.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Target length" htmlFor="durationSeconds">
              <Select id="durationSeconds" name="durationSeconds" defaultValue="45">
                {DURATIONS.map((duration) => (
                  <option key={duration} value={duration}>
                    About {duration} seconds
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {state && !state.ok && state.message ? (
            <Alert tone="danger" title="Generation failed">
              <span className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {state.message}
              </span>
            </Alert>
          ) : null}

          <DialogFooter>
            <Button type="button" intent="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || unavailable}>
              <Sparkles className="size-4" aria-hidden />
              {pending ? "Generating…" : "Generate scenes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
