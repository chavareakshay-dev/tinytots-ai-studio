"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Image as ImageIcon,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import type { ProviderDescriptor } from "@tinytots/ai-core";
import { Alert } from "@/components/ui/alert";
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
import { cn } from "@/lib/utils";
import {
  deleteSceneImageAction,
  generateSceneImagesAction,
  selectSceneImageAction,
} from "../actions";

export type SceneImageView = {
  id: string;
  provider: string;
  model: string | null;
  prompt: string;
  negativePrompt: string | null;
  status: string;
  isSelected: boolean;
  previewDataUri: string | null;
  filePath: string | null;
  width: number | null;
  height: number | null;
  seed: number | null;
  metadataJson: string | null;
};

export type SceneWithImages = {
  id: string;
  orderIndex: number;
  title: string | null;
  description: string | null;
  visualPrompt: string | null;
  characters: Array<{ id: string; name: string }>;
  generatedImages: SceneImageView[];
};

function imageSrc(image: SceneImageView): string | null {
  if (image.previewDataUri) return image.previewDataUri;
  if (image.filePath) return `/api/media/image/${image.id}`;
  return null;
}

function isMockImage(image: SceneImageView): boolean {
  if (image.provider === "mock") return true;
  try {
    const metadata = JSON.parse(image.metadataJson ?? "{}") as { isMock?: unknown };
    return metadata.isMock === true;
  } catch {
    return false;
  }
}

export function ImageStudio({
  projectId,
  scenes,
  provider,
}: {
  projectId: string;
  scenes: SceneWithImages[];
  provider: ProviderDescriptor | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [dialogScene, setDialogScene] = useState<SceneWithImages | null>(null);
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [seed, setSeed] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generating, startGenerating] = useTransition();
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    scene: SceneWithImages;
    image: SceneImageView;
  } | null>(null);
  const [deleting, startDeleting] = useTransition();

  const unknownProvider = provider === null;
  const isMock = provider?.isMock ?? false;
  const totalImages = scenes.reduce((sum, scene) => sum + scene.generatedImages.length, 0);

  function openGenerate(scene: SceneWithImages) {
    setDialogScene(scene);
    setPrompt(scene.visualPrompt ?? scene.description ?? "");
    setNegativePrompt("");
    setSeed("");
    setFieldErrors({});
  }

  function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialogScene) return;

    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("sceneId", dialogScene.id);
    formData.set("prompt", prompt);
    formData.set("negativePrompt", negativePrompt);
    formData.set("seed", seed);

    startGenerating(async () => {
      const result = await generateSceneImagesAction(null, formData);
      if (result.ok) {
        toast({
          title: result.message ?? "Images generated",
          description: result.isMock
            ? "Labelled placeholders were created. No image model was called."
            : undefined,
          tone: "success",
        });
        setDialogScene(null);
        router.refresh();
      } else {
        setFieldErrors(result.fieldErrors ?? {});
        toast({
          title: "Could not generate images",
          description: result.message ?? result.fieldErrors?.prompt,
          tone: "error",
        });
      }
    });
  }

  async function select(scene: SceneWithImages, image: SceneImageView) {
    if (image.isSelected || selectingId) return;
    setSelectingId(image.id);
    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("sceneId", scene.id);
    formData.set("imageId", image.id);

    try {
      const result = await selectSceneImageAction(null, formData);
      if (result.ok) {
        router.refresh();
      } else {
        toast({ title: "Could not select image", description: result.message, tone: "error" });
      }
    } finally {
      setSelectingId(null);
    }
  }

  function remove() {
    if (!deleteTarget) return;
    const { scene, image } = deleteTarget;

    startDeleting(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("sceneId", scene.id);
      formData.set("imageId", image.id);
      const result = await deleteSceneImageAction(null, formData);
      if (result.ok) {
        toast({ title: "Image version deleted", tone: "success" });
        setDeleteTarget(null);
        router.refresh();
      } else {
        toast({
          title: "Could not delete image",
          description: result.message,
          tone: "error",
        });
      }
    });
  }

  return (
    <Card id="images">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>Scene images</CardTitle>
          <CardDescription>
            Generate a still for each scene. Every version is kept so you can compare and switch.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={unknownProvider ? "danger" : isMock ? "warning" : "success"}>
            {unknownProvider
              ? "Unknown provider"
              : isMock
                ? "Mock provider"
                : (provider?.name ?? "Image provider")}
          </Badge>
          <Badge tone={totalImages > 0 ? "success" : "outline"}>
            {totalImages} image{totalImages === 1 ? "" : "s"}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {unknownProvider ? (
          <Alert tone="danger" title="AI_IMAGE_PROVIDER is not recognised">
            Generation will fail until the image provider is set to <code>mock</code> or{" "}
            <code>comfyui</code>. No mock output is substituted silently.
          </Alert>
        ) : null}

        {isMock ? (
          <Alert tone="warning" title="Mock previews, not generated art">
            The mock provider draws labelled SVG placeholders and never calls an image model.
            Configure a local ComfyUI workflow and set <code>AI_IMAGE_PROVIDER=comfyui</code> for
            real output.
          </Alert>
        ) : null}

        {scenes.length === 0 ? (
          <EmptyState
            icon={ImageIcon}
            title="No scenes to illustrate"
            description="Generate a script or add a scene first. Images are attached to a scene."
            className="border-0 bg-transparent py-6"
          />
        ) : (
          <div className="space-y-4">
            {scenes.map((scene) => {
              const selected =
                scene.generatedImages.find((image) => image.isSelected) ??
                scene.generatedImages[0] ??
                null;
              const src = selected ? imageSrc(selected) : null;

              return (
                <div
                  key={scene.id}
                  className="grid gap-3 rounded-xl border border-border bg-surface p-3 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]"
                >
                  <div className="relative aspect-video overflow-hidden rounded-lg border border-border bg-surface-muted">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={src}
                        alt={
                          selected?.isSelected
                            ? `Selected image for scene ${scene.orderIndex}`
                            : `Latest image for scene ${scene.orderIndex}`
                        }
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full flex-col items-center justify-center gap-1 text-muted">
                        <ImageIcon className="size-6" aria-hidden />
                        <span className="text-[10px]">No image yet</span>
                      </div>
                    )}
                    {selected && isMockImage(selected) ? (
                      <span className="absolute top-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-white">
                        MOCK
                      </span>
                    ) : null}
                  </div>

                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-foreground">
                          <span className="mr-1.5 text-muted">#{scene.orderIndex}</span>
                          {scene.title ?? "Untitled scene"}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">
                          {scene.visualPrompt || scene.description || "No visual prompt yet."}
                        </p>
                        {scene.characters.length > 0 ? (
                          <p className="mt-1 text-[10px] text-muted">
                            Cast: {scene.characters.map((character) => character.name).join(", ")}
                          </p>
                        ) : null}
                      </div>
                      <Button
                        intent={scene.generatedImages.length > 0 ? "secondary" : "primary"}
                        size="sm"
                        onClick={() => openGenerate(scene)}
                      >
                        {scene.generatedImages.length > 0 ? (
                          <RefreshCw className="size-3.5" aria-hidden />
                        ) : (
                          <Wand2 className="size-3.5" aria-hidden />
                        )}
                        {scene.generatedImages.length > 0 ? "Regenerate" : "Generate"}
                      </Button>
                    </div>

                    {scene.generatedImages.length > 0 ? (
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-medium tracking-wide text-muted uppercase">
                          Versions
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {scene.generatedImages.map((image) => {
                            const thumb = imageSrc(image);
                            const mock = isMockImage(image);
                            return (
                              <div key={image.id} className="group relative">
                                <button
                                  type="button"
                                  onClick={() => void select(scene, image)}
                                  disabled={selectingId !== null}
                                  className={cn(
                                    "relative block size-14 overflow-hidden rounded-md border-2 transition-colors",
                                    image.isSelected
                                      ? "border-primary"
                                      : "border-border hover:border-border-strong",
                                  )}
                                  aria-label={`Select image version for scene ${scene.orderIndex}`}
                                  aria-pressed={image.isSelected}
                                >
                                  {thumb ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={thumb}
                                      alt=""
                                      className="size-full object-cover"
                                    />
                                  ) : (
                                    <span className="flex size-full items-center justify-center bg-surface-muted text-muted">
                                      <ImageIcon className="size-4" aria-hidden />
                                    </span>
                                  )}
                                  {image.isSelected ? (
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                                      {selectingId === image.id ? (
                                        <LoaderCircle
                                          className="size-3.5 animate-spin text-white"
                                          aria-hidden
                                        />
                                      ) : (
                                        <Check className="size-3.5 text-white" aria-hidden />
                                      )}
                                    </span>
                                  ) : null}
                                  {mock ? (
                                    <span className="absolute bottom-0.5 left-0.5 rounded bg-black/65 px-1 text-[8px] font-semibold text-white">
                                      MOCK
                                    </span>
                                  ) : null}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ scene, image })}
                                  className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-border bg-surface text-muted shadow-sm transition-colors hover:text-danger"
                                  aria-label={`Delete image version for scene ${scene.orderIndex}`}
                                >
                                  <Trash2 className="size-2.5" aria-hidden />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted">
                        Generate the first version. Mock previews are labelled and free.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      <Dialog open={dialogScene !== null} onOpenChange={(open) => !open && setDialogScene(null)}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={generate} className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                {dialogScene && dialogScene.generatedImages.length > 0
                  ? `Regenerate scene ${dialogScene.orderIndex}`
                  : `Generate scene ${dialogScene?.orderIndex ?? ""} image`}
              </DialogTitle>
              <DialogDescription>
                The prompt is built from the scene visual prompt and its cast. Existing versions are
                kept.
              </DialogDescription>
            </DialogHeader>

            {isMock ? (
              <Alert tone="warning" title="This creates labelled placeholders">
                The mock provider does not call an image model. The result is an SVG placeholder
                marked MOCK.
              </Alert>
            ) : null}

            <Field
              label="Prompt"
              htmlFor="image-prompt"
              hint="Edit the scene prompt for this generation only."
              error={fieldErrors.prompt}
            >
              <Textarea
                id="image-prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                maxLength={2_000}
                className="min-h-24 text-[13px]"
                placeholder="Flat 2D children's animation still of a small fox in a moonlit forest"
              />
            </Field>

            <Field
              label="Negative prompt"
              htmlFor="image-negative-prompt"
              hint="Optional. Things to avoid."
              error={fieldErrors.negativePrompt}
            >
              <Input
                id="image-negative-prompt"
                value={negativePrompt}
                onChange={(event) => setNegativePrompt(event.target.value)}
                maxLength={1_000}
                placeholder="text, watermark, extra limbs, photorealism"
              />
            </Field>

            <Field label="Seed" htmlFor="image-seed" hint="Optional. Reuse a seed for a similar result.">
              <Input
                id="image-seed"
                type="number"
                min={0}
                max={2_147_483_647}
                step={1}
                value={seed}
                onChange={(event) => setSeed(event.target.value)}
                placeholder="Random"
                className="w-40"
              />
            </Field>

            <DialogFooter>
              <Button
                intent="secondary"
                onClick={() => setDialogScene(null)}
                disabled={generating}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={generating}>
                {generating ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Sparkles className="size-4" aria-hidden />
                )}
                {generating ? "Generating…" : "Generate images"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this image version?</DialogTitle>
            <DialogDescription>
              The selected image is replaced by the newest remaining version. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button intent="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button intent="danger" onClick={remove} disabled={deleting}>
              {deleting ? "Deleting…" : "Delete image"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
