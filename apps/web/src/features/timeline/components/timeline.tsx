"use client";

import { useState } from "react";
import {
  AudioLines,
  Clapperboard,
  Film,
  Image as ImageIcon,
  Layers,
  Play,
  Users,
} from "lucide-react";
import { formatDuration } from "@tinytots/shared";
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
import { cn } from "@/lib/utils";

export type TimelineImage = {
  id: string;
  isSelected: boolean;
  previewDataUri: string | null;
  width: number | null;
  height: number | null;
};

export type TimelineScene = {
  id: string;
  orderIndex: number;
  title: string | null;
  description: string | null;
  narration: string | null;
  durationSeconds: number | null;
  characters: Array<{ id: string; name: string }>;
  voiceover: {
    id: string;
    provider: string;
    durationSeconds: number | null;
    mimeType: string | null;
  } | null;
  images: TimelineImage[];
  motion: { status: string; durationSeconds: number | null } | null;
};

function imageSrc(image: TimelineImage | null): string | null {
  if (!image) return null;
  return image.previewDataUri ?? `/api/media/image/${image.id}`;
}

export function Timeline({
  scenes,
  audioCount,
}: {
  scenes: TimelineScene[];
  audioCount: number;
}) {
  const [preview, setPreview] = useState<TimelineScene | null>(null);

  const totalSeconds = scenes.reduce(
    (sum, scene) => sum + (scene.durationSeconds ?? scene.voiceover?.durationSeconds ?? 0),
    0,
  );
  const voiced = scenes.filter((scene) => scene.voiceover).length;
  const visual = scenes.filter((scene) => scene.images.some((image) => image.isSelected)).length;

  return (
    <Card id="timeline">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>Timeline preview</CardTitle>
          <CardDescription>
            A read-only assembly view. Play narration, check the selected still and review timing
            before rendering.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="outline">
            <Film className="size-3" aria-hidden /> {formatDuration(totalSeconds)}
          </Badge>
          <Badge tone={visual === scenes.length && scenes.length > 0 ? "success" : "outline"}>
            <ImageIcon className="size-3" aria-hidden /> {visual}/{scenes.length} stills
          </Badge>
          <Badge tone={voiced === scenes.length && scenes.length > 0 ? "success" : "outline"}>
            <AudioLines className="size-3" aria-hidden /> {voiced}/{scenes.length} voiced
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {scenes.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="Nothing to assemble yet"
            description="Add scenes, cast members and images to see the timeline."
            className="border-0 bg-transparent py-6"
          />
        ) : (
          <>
            <div
              className="flex h-3 w-full overflow-hidden rounded-full border border-border bg-surface-muted"
              role="img"
              aria-label={`Timeline of ${scenes.length} scenes, ${formatDuration(totalSeconds)} total`}
            >
              {scenes.map((scene, index) => {
                const seconds = scene.durationSeconds ?? scene.voiceover?.durationSeconds ?? 0;
                return (
                  <span
                    key={scene.id}
                    className={cn(
                      "h-full border-r border-background/60 last:border-r-0",
                      index % 2 === 0 ? "bg-primary/55" : "bg-accent/45",
                    )}
                    style={{ width: `${totalSeconds > 0 ? Math.max(2, (seconds / totalSeconds) * 100) : 100 / scenes.length}%` }}
                    title={`${scene.title || `Scene ${scene.orderIndex}`} · ${formatDuration(seconds)}`}
                  />
                );
              })}
            </div>

            <ul className="space-y-2">
              {scenes.map((scene) => {
                const image = scene.images.find((item) => item.isSelected) ?? null;
                const src = imageSrc(image);
                return (
                  <li
                    key={scene.id}
                    className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-muted">
                        {src ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={src}
                            alt={`Selected still for scene ${scene.orderIndex}`}
                            className="size-full object-cover"
                          />
                        ) : (
                          <ImageIcon className="size-4 text-muted" aria-hidden />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-foreground">
                          <span className="font-mono text-[11px] text-muted">#{scene.orderIndex}</span>{" "}
                          {scene.title || "Untitled scene"}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-[10px] text-muted">
                          {scene.narration?.trim() || "No narration text"}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {scene.voiceover ? (
                            <Badge tone={scene.voiceover.provider === "mock" ? "warning" : "success"}>
                              {scene.voiceover.provider === "mock" ? "Mock tone" : "Narration"}
                            </Badge>
                          ) : (
                            <Badge tone="outline">No audio</Badge>
                          )}
                          {scene.motion ? (
                            <Badge tone="outline">
                              <Clapperboard className="size-2.5" aria-hidden /> Plan
                            </Badge>
                          ) : null}
                          {scene.characters.length > 0 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-muted">
                              <Users className="size-2.5" aria-hidden />
                              {scene.characters.map((character) => character.name).join(", ")}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-[11px] text-muted">
                        {formatDuration(scene.durationSeconds ?? scene.voiceover?.durationSeconds)}
                      </span>
                      <Button size="sm" intent="secondary" onClick={() => setPreview(scene)}>
                        <Play className="size-3.5" aria-hidden />
                        Preview
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <p className="text-[10px] leading-relaxed text-muted">
              {audioCount} project track{audioCount === 1 ? "" : "s"} attached. Mixing, subtitles and
              the final MP4 are produced by the background render worker.{" "}
              <a href="#render" className="font-medium text-accent hover:underline">
                Queue a render
              </a>
              .
            </p>
          </>
        )}
      </CardContent>

      <Dialog open={preview !== null} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="sm:max-w-xl">
          {preview ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  Scene {preview.orderIndex} · {preview.title || "Untitled scene"}
                </DialogTitle>
                <DialogDescription>
                  {formatDuration(preview.durationSeconds ?? preview.voiceover?.durationSeconds)} ·{" "}
                  {preview.characters.length > 0
                    ? preview.characters.map((character) => character.name).join(", ")
                    : "No cast assigned"}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                {imageSrc(preview.images.find((image) => image.isSelected) ?? null) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={
                      imageSrc(preview.images.find((image) => image.isSelected) ?? null) ?? undefined
                    }
                    alt={`Selected still for scene ${preview.orderIndex}`}
                    className="aspect-video w-full rounded-lg border border-border object-cover"
                  />
                ) : (
                  <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[11px] text-muted">
                    No selected image for this scene.
                  </p>
                )}

                {preview.voiceover?.mimeType ? (
                  <audio
                    controls
                    preload="none"
                    src={`/api/media/voiceover/${preview.voiceover.id}`}
                    className="h-9 w-full"
                  >
                    Your browser does not support audio playback.
                  </audio>
                ) : (
                  <p className="text-[11px] text-muted">
                    No narration audio yet. Generate a take in the narration section.
                  </p>
                )}

                <div className="rounded-lg bg-surface-muted/60 px-3 py-2.5">
                  <p className="text-[10px] font-medium tracking-wide text-muted uppercase">
                    Narration
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-foreground">
                    {preview.narration?.trim() || "—"}
                  </p>
                </div>

                {preview.description?.trim() ? (
                  <div>
                    <p className="text-[10px] font-medium tracking-wide text-muted uppercase">
                      Scene note
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">{preview.description}</p>
                  </div>
                ) : null}
              </div>

              <DialogFooter>
                <Button intent="secondary" onClick={() => setPreview(null)}>
                  Close
                </Button>
                <a href={`#scene-${preview.id}`} onClick={() => setPreview(null)}>
                  <Button>Edit scene</Button>
                </a>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
