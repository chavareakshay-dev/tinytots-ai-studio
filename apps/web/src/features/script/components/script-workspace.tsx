"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleAlert, LoaderCircle, Save } from "lucide-react";
import { countWords } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/input";
import { saveScriptAction } from "../actions";
import { GenerateScriptDialog, type ScriptProviderView } from "./generate-script-dialog";

type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

const AUTOSAVE_MS = 1_200;

export function ScriptWorkspace({
  projectId,
  initialContent,
  source,
  provider,
  scriptProvider,
  sceneCount,
}: {
  projectId: string;
  initialContent: string;
  source: string | null;
  provider: string | null;
  scriptProvider: ScriptProviderView;
  sceneCount: number;
}) {
  const [content, setContent] = useState(initialContent);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [message, setMessage] = useState("");

  const contentRef = useRef(initialContent);
  const lastSavedRef = useRef(initialContent);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sequenceRef = useRef(0);

  const wordCount = useMemo(() => countWords(content), [content]);
  const dirty = content !== lastSavedRef.current;

  const persist = useCallback(
    async (value: string) => {
      const sequence = ++sequenceRef.current;
      setStatus("saving");
      setMessage("");

      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("content", value);

      try {
        const result = await saveScriptAction(null, formData);
        // A newer save has started; ignore this stale response.
        if (sequenceRef.current !== sequence) return;

        if (result.ok) {
          lastSavedRef.current = value;
          setStatus(contentRef.current === value ? "saved" : "dirty");
        } else {
          setStatus("error");
          setMessage(result.message ?? "The script could not be saved.");
        }
      } catch {
        if (sequenceRef.current !== sequence) return;
        setStatus("error");
        setMessage("The script could not be saved. Check your connection and try again.");
      }
    },
    [projectId],
  );

  // Debounced autosave. The effect never calls setState synchronously, so it
  // cannot fight the controlled textarea.
  useEffect(() => {
    if (content === lastSavedRef.current) return;

    timerRef.current = setTimeout(() => {
      void persist(content);
    }, AUTOSAVE_MS);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [content, persist]);

  // Adopt server-side changes (for example after AI generation) when there is
  // no unsaved local edit that would be lost.
  useEffect(() => {
    if (initialContent === lastSavedRef.current) return;
    if (contentRef.current !== lastSavedRef.current) return;

    lastSavedRef.current = initialContent;
    contentRef.current = initialContent;
    setContent(initialContent);
    setStatus("idle");
  }, [initialContent]);

  function handleChange(next: string) {
    contentRef.current = next;
    setContent(next);
    setMessage("");
    setStatus(next === lastSavedRef.current ? "saved" : "dirty");
  }

  function saveNow() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (content === lastSavedRef.current) {
      setStatus("saved");
      return;
    }
    void persist(content);
  }

  const statusLabel = (() => {
    if (status === "saving") return "Saving…";
    if (status === "saved") return "Saved";
    if (status === "dirty") return "Unsaved changes";
    if (status === "error") return message;
    return "Autosaves after typing stops";
  })();

  const isAi = source === "AI";
  // Label from the stored script, not the currently selected provider, so
  // changing AI_SCRIPT_PROVIDER later cannot mislabel an existing script.
  const isMockScript = isAi && provider === "mock";

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>Script</CardTitle>
          <CardDescription>
            Write the story yourself or generate a draft. Edits save automatically.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {source ? (
            <Badge tone={isAi ? "accent" : "neutral"}>
              {isAi ? `AI · ${provider ?? "provider"}` : "Manual"}
            </Badge>
          ) : (
            <Badge tone="outline">No script</Badge>
          )}
          <GenerateScriptDialog
            projectId={projectId}
            provider={scriptProvider}
            hasExistingContent={Boolean(initialContent.trim())}
            existingSceneCount={sceneCount}
          />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {isMockScript ? (
          <Alert tone="info" title="This script is mock output">
            It was produced by the mock provider for testing. The scenes are deterministic
            placeholders, not AI writing — every one is labelled MOCK in the storyboard.
          </Alert>
        ) : null}

        {isAi && !isMockScript ? (
          <Alert tone="info" title={`Generated with ${provider ?? scriptProvider.name}`}>
            Review names, facts and safety before publishing. Your edits are saved as manual
            changes but the AI origin stays labelled.
          </Alert>
        ) : null}

        <Field
          label="Script editor"
          htmlFor="script"
          hint="Plain text. Blank lines separate story sections and scenes."
        >
          <Textarea
            id="script"
            name="script"
            value={content}
            onChange={(event) => handleChange(event.target.value)}
            onBlur={() => {
              if (dirty) saveNow();
            }}
            placeholder="Start writing, or use “Generate script” for a draft…"
            className="min-h-[280px] font-mono text-[12.5px] leading-relaxed"
            spellCheck
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-muted">
            {wordCount} word{wordCount === 1 ? "" : "s"}
          </span>
          <span
            className={
              status === "error"
                ? "flex items-center gap-1.5 text-danger"
                : status === "dirty"
                  ? "flex items-center gap-1.5 text-warning"
                  : "flex items-center gap-1.5 text-muted"
            }
            aria-live="polite"
          >
            {status === "saving" ? (
              <LoaderCircle className="size-3 animate-spin" aria-hidden />
            ) : status === "saved" ? (
              <Check className="size-3 text-success" aria-hidden />
            ) : status === "error" ? (
              <CircleAlert className="size-3" aria-hidden />
            ) : null}
            {statusLabel}
          </span>
          <Button
            type="button"
            intent="secondary"
            size="sm"
            onClick={saveNow}
            disabled={!dirty || status === "saving"}
          >
            <Save className="size-3.5" aria-hidden />
            Save now
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
