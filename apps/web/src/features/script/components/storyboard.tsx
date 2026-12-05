"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CircleAlert,
  LayoutTemplate,
  LoaderCircle,
  Plus,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  addSceneAction,
  deleteSceneAction,
  moveSceneAction,
  updateSceneAction,
} from "../actions";
import { setSceneCharactersAction } from "@/features/characters/actions";

export type SceneView = {
  id: string;
  orderIndex: number;
  title: string | null;
  description: string | null;
  narration: string | null;
  visualPrompt: string | null;
  cameraDirection: string | null;
  animationInstruction: string | null;
  durationSeconds: number | null;
  status: string;
  characters: Array<{ id: string; name: string }>;
};

type SceneFields = {
  title: string;
  description: string;
  narration: string;
  visualPrompt: string;
  cameraDirection: string;
  animationInstruction: string;
  durationSeconds: string;
};

type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

const AUTOSAVE_MS = 1_000;

function toFields(scene: SceneView): SceneFields {
  return {
    title: scene.title ?? "",
    description: scene.description ?? "",
    narration: scene.narration ?? "",
    visualPrompt: scene.visualPrompt ?? "",
    cameraDirection: scene.cameraDirection ?? "",
    animationInstruction: scene.animationInstruction ?? "",
    durationSeconds: scene.durationSeconds === null ? "" : String(scene.durationSeconds),
  };
}

function SceneEditor({
  projectId,
  scene,
  isFirst,
  isLast,
  isMock,
  availableCharacters,
}: {
  projectId: string;
  scene: SceneView;
  isFirst: boolean;
  isLast: boolean;
  isMock: boolean;
  availableCharacters: Array<{ id: string; name: string }>;
}) {
  const initial = useMemo(() => toFields(scene), [scene]);
  const [fields, setFields] = useState<SceneFields>(initial);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [message, setMessage] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [castPending, startCast] = useTransition();

  const fieldsRef = useRef(initial);
  const lastSavedRef = useRef(JSON.stringify(initial));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sequenceRef = useRef(0);
  const router = useRouter();
  const { toast } = useToast();

  const dirty = JSON.stringify(fields) !== lastSavedRef.current;

  const persist = useCallback(
    async (value: SceneFields) => {
      const sequence = ++sequenceRef.current;
      setStatus("saving");
      setMessage("");

      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("sceneId", scene.id);
      formData.set("title", value.title);
      formData.set("description", value.description);
      formData.set("narration", value.narration);
      formData.set("visualPrompt", value.visualPrompt);
      formData.set("cameraDirection", value.cameraDirection);
      formData.set("animationInstruction", value.animationInstruction);
      formData.set("durationSeconds", value.durationSeconds);

      try {
        const result = await updateSceneAction(null, formData);
        if (sequenceRef.current !== sequence) return;

        if (result.ok) {
          lastSavedRef.current = JSON.stringify(value);
          setStatus(JSON.stringify(fieldsRef.current) === lastSavedRef.current ? "saved" : "dirty");
        } else {
          setStatus("error");
          setMessage(result.message ?? "The scene could not be saved.");
        }
      } catch {
        if (sequenceRef.current !== sequence) return;
        setStatus("error");
        setMessage("The scene could not be saved. Check your connection and try again.");
      }
    },
    [projectId, scene.id],
  );

  useEffect(() => {
    if (JSON.stringify(fields) === lastSavedRef.current) return;

    timerRef.current = setTimeout(() => {
      void persist(fields);
    }, AUTOSAVE_MS);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [fields, persist]);

  // Adopt server updates only when this scene has no unsaved local edits.
  useEffect(() => {
    const incoming = toFields(scene);
    const serialized = JSON.stringify(incoming);
    if (serialized === lastSavedRef.current) return;
    if (JSON.stringify(fieldsRef.current) !== lastSavedRef.current) return;

    lastSavedRef.current = serialized;
    fieldsRef.current = incoming;
    setFields(incoming);
    setStatus("idle");
  }, [scene]);

  function update<K extends keyof SceneFields>(key: K, value: SceneFields[K]) {
    setFields((current) => {
      const next = { ...current, [key]: value };
      fieldsRef.current = next;
      return next;
    });
    setStatus("dirty");
    setMessage("");
  }

  function saveNow() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirty) {
      setStatus("saved");
      return;
    }
    void persist(fields);
  }

  function move(direction: "up" | "down") {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("sceneId", scene.id);
      formData.set("direction", direction);
      const result = await moveSceneAction(null, formData);
      if (result.ok) {
        router.refresh();
      } else {
        toast({ title: "Could not move scene", description: result.message, tone: "error" });
      }
    });
  }

  function remove() {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("sceneId", scene.id);
      const result = await deleteSceneAction(null, formData);
      if (result.ok) {
        toast({ title: "Scene deleted", description: result.message, tone: "success" });
        setConfirmOpen(false);
        router.refresh();
      } else {
        toast({ title: "Could not delete scene", description: result.message, tone: "error" });
      }
    });
  }

  function toggleCast(characterId: string) {
    const current = scene.characters.map((character) => character.id);
    const next = current.includes(characterId)
      ? current.filter((id) => id !== characterId)
      : [...current, characterId];

    startCast(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("sceneId", scene.id);
      for (const id of next) formData.append("characterIds", id);

      const result = await setSceneCharactersAction(null, formData);
      if (result.ok) {
        router.refresh();
      } else {
        toast({ title: "Could not update cast", description: result.message, tone: "error" });
      }
    });
  }

  const statusLabel = (() => {
    if (status === "saving") return "Saving…";
    if (status === "saved") return "Saved";
    if (status === "dirty") return "Unsaved";
    if (status === "error") return message;
    return "";
  })();

  return (
    <div id={`scene-${scene.id}`} className="scroll-mt-20 rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary-soft text-[11px] font-semibold text-primary">
          {scene.orderIndex}
        </span>
        {isMock ? <Badge tone="warning">MOCK</Badge> : null}
        <Input
          value={fields.title}
          onChange={(event) => update("title", event.target.value)}
          onBlur={() => {
            if (dirty) saveNow();
          }}
          aria-label={`Scene ${scene.orderIndex} title`}
          placeholder={`Scene ${scene.orderIndex} title`}
          className="h-8 min-w-0 flex-1 border-transparent bg-transparent px-2 font-medium shadow-none"
        />
        <div className="flex items-center gap-1">
          <label htmlFor={`duration-${scene.id}`} className="sr-only">
            Scene {scene.orderIndex} duration in seconds
          </label>
          <Input
            id={`duration-${scene.id}`}
            type="number"
            min={1}
            max={60}
            step="any"
            value={fields.durationSeconds}
            onChange={(event) => update("durationSeconds", event.target.value)}
            onBlur={() => {
              if (dirty) saveNow();
            }}
            className="h-8 w-16 text-center"
          />
          <span className="text-[10px] text-muted">s</span>
          <Button
            intent="ghost"
            size="icon-sm"
            onClick={() => move("up")}
            disabled={isFirst || pending}
            aria-label={`Move scene ${scene.orderIndex} up`}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            intent="ghost"
            size="icon-sm"
            onClick={() => move("down")}
            disabled={isLast || pending}
            aria-label={`Move scene ${scene.orderIndex} down`}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button
            intent="danger-ghost"
            size="icon-sm"
            onClick={() => setConfirmOpen(true)}
            disabled={pending}
            aria-label={`Delete scene ${scene.orderIndex}`}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>

      <div className="space-y-3 p-3">
        <Field label="Description" htmlFor={`description-${scene.id}`}>
          <Textarea
            id={`description-${scene.id}`}
            value={fields.description}
            onChange={(event) => update("description", event.target.value)}
            onBlur={() => {
              if (dirty) saveNow();
            }}
            placeholder="What happens in this shot?"
            className="min-h-16 text-[12.5px]"
          />
        </Field>

        <Field
          label="Narration"
          htmlFor={`narration-${scene.id}`}
          hint="Used by the narration generator in the audio section."
        >
          <Textarea
            id={`narration-${scene.id}`}
            value={fields.narration}
            onChange={(event) => update("narration", event.target.value)}
            onBlur={() => {
              if (dirty) saveNow();
            }}
            placeholder="One or two gentle sentences."
            className="min-h-20 text-[12.5px]"
          />
        </Field>

        <details className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2">
          <summary className="cursor-pointer text-[11px] font-medium text-accent select-none">
            Visual prompt, camera &amp; animation
          </summary>
          <div className="mt-3 space-y-3">
            <Field label="Visual prompt" htmlFor={`visual-${scene.id}`}>
              <Textarea
                id={`visual-${scene.id}`}
                value={fields.visualPrompt}
                onChange={(event) => update("visualPrompt", event.target.value)}
                onBlur={() => {
                  if (dirty) saveNow();
                }}
                placeholder="Flat 2D children's animation, no text"
                className="min-h-20 text-[12.5px]"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Camera direction" htmlFor={`camera-${scene.id}`}>
                <Input
                  id={`camera-${scene.id}`}
                  value={fields.cameraDirection}
                  onChange={(event) => update("cameraDirection", event.target.value)}
                  onBlur={() => {
                    if (dirty) saveNow();
                  }}
                  placeholder="Slow push-in, eye level"
                />
              </Field>
              <Field label="Animation note" htmlFor={`animation-${scene.id}`}>
                <Input
                  id={`animation-${scene.id}`}
                  value={fields.animationInstruction}
                  onChange={(event) => update("animationInstruction", event.target.value)}
                  onBlur={() => {
                    if (dirty) saveNow();
                  }}
                  placeholder="Gentle parallax; character blinks once"
                />
              </Field>
            </div>
          </div>
        </details>

        <div className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="flex items-center gap-1 text-[11px] font-medium text-muted">
              <Users className="size-3" aria-hidden />
              Cast
            </span>
            {availableCharacters.length === 0 ? (
              <span className="text-[11px] text-muted">
                Add characters in the Characters section to assign them here.
              </span>
            ) : (
              availableCharacters.map((character) => {
                const active = scene.characters.some((item) => item.id === character.id);
                return (
                  <button
                    key={character.id}
                    type="button"
                    onClick={() => toggleCast(character.id)}
                    disabled={castPending}
                    aria-pressed={active}
                    className={
                      active
                        ? "rounded-full border border-primary bg-primary-soft px-2 py-0.5 text-[10px] font-medium text-primary disabled:opacity-60"
                        : "rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] text-muted hover:border-border-strong hover:text-foreground disabled:opacity-60"
                    }
                  >
                    {character.name}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span
            className={
              status === "error"
                ? "flex items-center gap-1 text-danger"
                : status === "dirty"
                  ? "flex items-center gap-1 text-warning"
                  : "flex items-center gap-1 text-muted"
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
          <Button intent="ghost" size="sm" onClick={saveNow} disabled={!dirty || status === "saving"}>
            <Save className="size-3" aria-hidden />
            Save scene
          </Button>
        </div>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete scene {scene.orderIndex}?</DialogTitle>
            <DialogDescription>
              The scene and its narration are removed immediately. Remaining scenes are renumbered
              so the storyboard stays in order.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button intent="secondary" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button intent="danger" onClick={remove} disabled={pending}>
              {pending ? "Deleting…" : "Delete scene"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function Storyboard({
  projectId,
  scenes,
  characters = [],
  isMock = false,
}: {
  projectId: string;
  scenes: SceneView[];
  characters?: Array<{ id: string; name: string }>;
  isMock?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const { toast } = useToast();

  const totalDuration = scenes.reduce((sum, scene) => sum + (scene.durationSeconds ?? 0), 0);

  function addScene() {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      const result = await addSceneAction(null, formData);
      if (result.ok) {
        toast({ title: "Scene added", description: result.message, tone: "success" });
        router.refresh();
      } else {
        toast({ title: "Could not add scene", description: result.message, tone: "error" });
      }
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>Storyboard</CardTitle>
          <CardDescription>
            Each scene keeps its narration, visual prompt, camera direction and timing together.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={scenes.length > 0 ? "success" : "outline"}>
            {scenes.length} scene{scenes.length === 1 ? "" : "s"}
          </Badge>
          <Button intent="secondary" size="sm" onClick={addScene} disabled={pending}>
            <Plus className="size-3.5" aria-hidden />
            {pending ? "Adding…" : "Add scene"}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {scenes.length === 0 ? (
          <EmptyState
            icon={LayoutTemplate}
            title="No scenes yet"
            description="Generate a script to create scenes automatically, or add one and write it yourself."
            className="border-0 bg-transparent py-6"
          />
        ) : (
          <>
            <p className="text-[11px] text-muted">
              {scenes.length} scene{scenes.length === 1 ? "" : "s"} · about{" "}
              {Math.round(totalDuration)} seconds of storyboard
            </p>
            <div className="space-y-3">
              {scenes.map((scene, index) => (
                <SceneEditor
                  key={scene.id}
                  projectId={projectId}
                  scene={scene}
                  isFirst={index === 0}
                  isLast={index === scenes.length - 1}
                  isMock={isMock}
                  availableCharacters={characters}
                />
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
