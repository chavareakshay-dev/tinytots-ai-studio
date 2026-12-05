"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ImagePlus,
  LoaderCircle,
  Pencil,
  Trash2,
  Upload,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { LIMITS } from "@tinytots/shared";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  createCharacterAction,
  deleteCharacterAction,
  deleteCharacterAssetAction,
  updateCharacterAction,
  uploadCharacterAssetAction,
} from "../actions";

export type CharacterAssetView = {
  id: string;
  kind: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
};

export type CharacterView = {
  id: string;
  name: string;
  description: string;
  appearance: string | null;
  voiceId: string | null;
  assets: CharacterAssetView[];
};

const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];

type FormState = {
  name: string;
  description: string;
  appearance: string;
  voiceId: string;
};

const EMPTY_FORM: FormState = { name: "", description: "", appearance: "", voiceId: "" };

function CharacterAvatar({ character }: { character: CharacterView }) {
  const cover = character.assets[0];
  if (!cover) {
    return (
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-muted">
        <UserRound className="size-5" aria-hidden />
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/media/character/${cover.id}`}
      alt={`Reference for ${character.name}`}
      className="size-12 shrink-0 rounded-xl border border-border object-cover"
    />
  );
}

export function CharacterLibrary({
  projectId,
  characters,
  voices = [],
}: {
  projectId: string;
  characters: CharacterView[];
  voices?: Array<{ id: string; name: string; isMock: boolean }>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [dialogMode, setDialogMode] = useState<"create" | "edit" | null>(null);
  const [editing, setEditing] = useState<CharacterView | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formMessage, setFormMessage] = useState("");
  const [saving, startSaving] = useTransition();
  const [deleteTarget, setDeleteTarget] = useState<CharacterView | null>(null);
  const [deleting, startDeleting] = useTransition();
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [removingAssetId, setRemovingAssetId] = useState<string | null>(null);
  const uploadRefs = useRef(new Map<string, HTMLInputElement>());

  function openCreate() {
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormMessage("");
    setEditing(null);
    setDialogMode("create");
  }

  function openEdit(character: CharacterView) {
    setForm({
      name: character.name,
      description: character.description,
      appearance: character.appearance ?? "",
      voiceId: character.voiceId ?? "",
    });
    setFieldErrors({});
    setFormMessage("");
    setEditing(character);
    setDialogMode("edit");
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("name", form.name);
    formData.set("description", form.description);
    formData.set("appearance", form.appearance);
    formData.set("voiceId", form.voiceId);

    startSaving(async () => {
      const result =
        dialogMode === "edit" && editing
          ? await updateCharacterAction(null, (() => {
              formData.set("characterId", editing.id);
              return formData;
            })())
          : await createCharacterAction(null, formData);

      if (result.ok) {
        toast({ title: result.message ?? "Character saved", tone: "success" });
        setDialogMode(null);
        router.refresh();
      } else {
        setFieldErrors(result.fieldErrors ?? {});
        setFormMessage(result.message ?? "The character could not be saved.");
      }
    });
  }

  function remove() {
    if (!deleteTarget) return;
    startDeleting(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("characterId", deleteTarget.id);
      const result = await deleteCharacterAction(null, formData);
      if (result.ok) {
        toast({ title: result.message ?? "Character removed", tone: "success" });
        setDeleteTarget(null);
        router.refresh();
      } else {
        toast({
          title: "Could not remove character",
          description: result.message,
          tone: "error",
        });
      }
    });
  }

  async function upload(character: CharacterView, file: File | undefined) {
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      toast({ title: "Unsupported image", description: "Use PNG, JPEG or WebP.", tone: "error" });
      return;
    }

    if (file.size > LIMITS.uploadMaxBytes) {
      toast({
        title: "Image is too large",
        description: `Maximum size is ${Math.round(LIMITS.uploadMaxBytes / (1024 * 1024))} MB.`,
        tone: "error",
      });
      return;
    }

    setUploadingId(character.id);
    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("characterId", character.id);
    formData.set("file", file);

    try {
      const result = await uploadCharacterAssetAction(null, formData);
      if (result.ok) {
        toast({ title: "Reference image uploaded", tone: "success" });
        router.refresh();
      } else {
        toast({
          title: "Upload failed",
          description: result.message ?? result.fieldErrors?.file,
          tone: "error",
        });
      }
    } finally {
      setUploadingId(null);
      const input = uploadRefs.current.get(character.id);
      if (input) input.value = "";
    }
  }

  async function removeAsset(character: CharacterView, assetId: string) {
    setRemovingAssetId(assetId);
    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("characterId", character.id);
    formData.set("assetId", assetId);

    try {
      const result = await deleteCharacterAssetAction(null, formData);
      if (result.ok) {
        toast({ title: "Reference image removed", tone: "success" });
        router.refresh();
      } else {
        toast({
          title: "Could not remove image",
          description: result.message,
          tone: "error",
        });
      }
    } finally {
      setRemovingAssetId(null);
    }
  }

  return (
    <Card id="characters">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>Characters</CardTitle>
          <CardDescription>
            Reusable cast members. Their appearance is added to every scene image prompt.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={characters.length > 0 ? "success" : "outline"}>
            {characters.length} / {LIMITS.charactersPerProject}
          </Badge>
          <Button intent="secondary" size="sm" onClick={openCreate}>
            <Users className="size-3.5" aria-hidden />
            Add character
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {characters.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No characters yet"
            description="Add the cast once, then reuse them across scenes and image prompts."
            action={
              <Button size="sm" onClick={openCreate}>
                <Users className="size-3.5" aria-hidden />
                Add your first character
              </Button>
            }
            className="border-0 bg-transparent py-6"
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {characters.map((character) => (
              <div
                key={character.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3"
              >
                <div className="flex items-start gap-3">
                  <CharacterAvatar character={character} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-foreground">
                      {character.name}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">
                      {character.description}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      intent="ghost"
                      size="icon-sm"
                      onClick={() => openEdit(character)}
                      aria-label={`Edit ${character.name}`}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <Button
                      intent="danger-ghost"
                      size="icon-sm"
                      onClick={() => setDeleteTarget(character)}
                      aria-label={`Delete ${character.name}`}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </div>

                {character.appearance ? (
                  <p className="rounded-lg bg-surface-muted/60 px-2.5 py-2 text-[11px] leading-relaxed text-muted">
                    <span className="font-medium text-foreground">Look: </span>
                    {character.appearance}
                  </p>
                ) : null}

                {character.voiceId ? (
                  <p className="text-[11px] text-muted">
                    <span className="font-medium text-foreground">Voice: </span>
                    {voices.find((voice) => voice.id === character.voiceId)?.name ??
                      character.voiceId}
                    <span className="ml-1 text-[10px]">· assigned for narration</span>
                  </p>
                ) : null}

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {character.assets.map((asset) => (
                      <div key={asset.id} className="group relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/media/character/${asset.id}`}
                          alt={`Reference image for ${character.name}`}
                          className="size-14 rounded-lg border border-border object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeAsset(character, asset.id)}
                          disabled={removingAssetId === asset.id}
                          className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-border bg-surface text-muted shadow-sm transition-colors hover:text-danger disabled:opacity-50"
                          aria-label={`Remove reference image for ${character.name}`}
                        >
                          {removingAssetId === asset.id ? (
                            <LoaderCircle className="size-3 animate-spin" aria-hidden />
                          ) : (
                            <X className="size-3" aria-hidden />
                          )}
                        </button>
                      </div>
                    ))}

                    <label
                      className={cn(
                        buttonVariants({ intent: "outline", size: "sm" }),
                        "cursor-pointer",
                        uploadingId === character.id && "pointer-events-none opacity-60",
                      )}
                    >
                      {uploadingId === character.id ? (
                        <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                      ) : (
                        <ImagePlus className="size-3.5" aria-hidden />
                      )}
                      {uploadingId === character.id ? "Uploading…" : "Reference"}
                      <input
                        ref={(element) => {
                          if (element) uploadRefs.current.set(character.id, element);
                          else uploadRefs.current.delete(character.id);
                        }}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(event) => void upload(character, event.target.files?.[0])}
                        aria-label={`Upload reference image for ${character.name}`}
                      />
                    </label>
                  </div>
                  <p className="text-[10px] text-muted">
                    PNG, JPEG or WebP · up to{" "}
                    {Math.round(LIMITS.uploadMaxBytes / (1024 * 1024))} MB · stored locally
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog open={dialogMode !== null} onOpenChange={(open) => !open && setDialogMode(null)}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                {dialogMode === "edit" ? `Edit ${editing?.name ?? "character"}` : "Add a character"}
              </DialogTitle>
              <DialogDescription>
                Describe who they are and how they look. Keep the look consistent across scenes.
              </DialogDescription>
            </DialogHeader>

            <Field label="Name" htmlFor="character-name" error={fieldErrors.name}>
              <Input
                id="character-name"
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                maxLength={LIMITS.characterNameMax}
                placeholder="Milo the fox"
                autoFocus
              />
            </Field>

            <Field
              label="Description"
              htmlFor="character-description"
              hint="Personality and role in the story."
              error={fieldErrors.description}
            >
              <Textarea
                id="character-description"
                value={form.description}
                onChange={(event) =>
                  setForm((current) => ({ ...current, description: event.target.value }))
                }
                maxLength={LIMITS.characterDescriptionMax}
                placeholder="A curious young fox who helps lost fireflies find their way home."
                className="min-h-20 text-[13px]"
              />
            </Field>

            <Field
              label="Appearance"
              htmlFor="character-appearance"
              hint="Added to every image prompt that includes this character."
              error={fieldErrors.appearance}
            >
              <Textarea
                id="character-appearance"
                value={form.appearance}
                onChange={(event) =>
                  setForm((current) => ({ ...current, appearance: event.target.value }))
                }
                maxLength={LIMITS.characterAppearanceMax}
                placeholder="Small orange fox, cream chest, oversized green scarf, big friendly eyes."
                className="min-h-20 text-[13px]"
              />
            </Field>

            <Field
              label="Voice"
              htmlFor="character-voice"
              hint="Used when a scene containing this character generates narration."
              error={fieldErrors.voiceId}
            >
              <Select
                id="character-voice"
                value={form.voiceId}
                onChange={(event) =>
                  setForm((current) => ({ ...current, voiceId: event.target.value }))
                }
              >
                <option value="">No voice assigned</option>
                {voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                    {voice.isMock ? " (mock tone)" : ""}
                  </option>
                ))}
              </Select>
            </Field>

            {formMessage ? (
              <p className="text-xs text-danger" role="alert">
                {formMessage}
              </p>
            ) : null}

            <DialogFooter>
              <Button intent="secondary" onClick={() => setDialogMode(null)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Upload className="size-4" aria-hidden />
                )}
                {saving ? "Saving…" : dialogMode === "edit" ? "Save changes" : "Add character"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove {deleteTarget?.name}?</DialogTitle>
            <DialogDescription>
              The character and its uploaded reference images are deleted. Existing generated
              images stay in the scene history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button intent="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button intent="danger" onClick={remove} disabled={deleting}>
              {deleting ? "Removing…" : "Remove character"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
