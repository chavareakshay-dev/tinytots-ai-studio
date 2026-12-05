"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AudioLines, LoaderCircle, Music2, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  AUDIO_LIBRARY,
  AUDIO_LIMITS,
  formatDuration,
  type AudioLibraryKind,
} from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { addAudioAssetAction, deleteAudioAssetAction } from "../actions";

export type AudioAssetView = {
  id: string;
  kind: string;
  name: string;
  durationSeconds: number | null;
  source: string | null;
  license: string | null;
};

export function SoundLibrary({
  projectId,
  assets,
}: {
  projectId: string;
  assets: AudioAssetView[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = useState<AudioLibraryKind>("MUSIC");
  const [pendingTrack, setPendingTrack] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const addedIds = new Set(
    assets.map((asset) => asset.source?.replace("local-synth:", "") ?? ""),
  );
  const tracks = AUDIO_LIBRARY.filter((track) => track.kind === tab);
  const musicCount = assets.filter((asset) => asset.kind === "MUSIC").length;
  const sfxCount = assets.filter((asset) => asset.kind === "SFX").length;

  function add(trackId: string) {
    setPendingTrack(trackId);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("trackId", trackId);
      const result = await addAudioAssetAction(null, formData);
      setPendingTrack(null);
      if (result.ok) {
        toast({ title: "Track added", description: result.message, tone: "success" });
        router.refresh();
      } else {
        toast({ title: "Could not add track", description: result.message, tone: "error" });
      }
    });
  }

  function remove(assetId: string, name: string) {
    setPendingDelete(assetId);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("assetId", assetId);
      const result = await deleteAudioAssetAction(null, formData);
      setPendingDelete(null);
      if (result.ok) {
        toast({ title: `${name} removed`, tone: "success" });
        router.refresh();
      } else {
        toast({ title: "Could not remove track", description: result.message, tone: "error" });
      }
    });
  }

  return (
    <Card id="sound">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>Music &amp; sound</CardTitle>
          <CardDescription>
            Original demo tones generated on this server. The worker mixes only the first music
            track; sound effects are not placed on the timeline yet.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="outline">
            <Music2 className="size-3" aria-hidden /> {musicCount}/{AUDIO_LIMITS.musicPerProject}
          </Badge>
          <Badge tone="outline">
            <Sparkles className="size-3" aria-hidden /> {sfxCount}/{AUDIO_LIMITS.sfxPerProject}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <Alert tone="info" title="Locally synthesised, not AI music">
          These are short original Wave patterns created by the app. They are not licensed music
          and no AI model is called. Adding a track does not mix or export it yet.
        </Alert>

        <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-muted/40 p-1">
          {(["MUSIC", "SFX"] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => setTab(kind)}
              aria-pressed={tab === kind}
              className={cn(
                "flex-1 rounded-md px-3 py-1.5 text-[11px] font-medium transition-colors",
                tab === kind
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted hover:text-foreground",
              )}
            >
              {kind === "MUSIC" ? "Music" : "Sound effects"}
            </button>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {tracks.map((track) => {
            const added = addedIds.has(track.id);
            return (
              <div key={track.id} className="rounded-xl border border-border bg-surface p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-semibold text-foreground">{track.name}</p>
                    <p className="mt-0.5 text-[10px] text-muted">
                      {track.mood} · {formatDuration(track.durationSeconds)}
                    </p>
                  </div>
                  <Button
                    size="icon-sm"
                    intent={added ? "ghost" : "secondary"}
                    onClick={() => add(track.id)}
                    disabled={added || pendingTrack === track.id}
                    aria-label={added ? `${track.name} is already added` : `Add ${track.name}`}
                  >
                    {pendingTrack === track.id ? (
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                    ) : added ? (
                      <AudioLines className="size-3.5" aria-hidden />
                    ) : (
                      <Plus className="size-3.5" aria-hidden />
                    )}
                  </Button>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[10px] leading-relaxed text-muted">
                  {track.description}
                </p>
              </div>
            );
          })}
        </div>

        {assets.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-3 text-[11px] text-muted">
            No tracks attached yet. Add music or an effect above to preview it.
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-foreground">Attached to this project</p>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {assets.map((asset) => (
                <li key={asset.id} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Badge tone="outline">{asset.kind === "MUSIC" ? "Music" : "SFX"}</Badge>
                      <span className="truncate text-[12px] font-medium text-foreground">
                        {asset.name}
                      </span>
                      {asset.durationSeconds ? (
                        <span className="text-[10px] text-muted">
                          {formatDuration(asset.durationSeconds)}
                        </span>
                      ) : null}
                    </div>
                    <Button
                      size="sm"
                      intent="danger-ghost"
                      onClick={() => remove(asset.id, asset.name)}
                      disabled={pendingDelete === asset.id}
                    >
                      {pendingDelete === asset.id ? (
                        <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                      ) : (
                        <Trash2 className="size-3.5" aria-hidden />
                      )}
                      Remove
                    </Button>
                  </div>
                  <audio
                    controls
                    preload="none"
                    src={`/api/media/audio/${asset.id}`}
                    className="h-9 w-full max-w-md"
                  >
                    Your browser does not support audio playback.
                  </audio>
                  {asset.license ? (
                    <p className="text-[10px] text-muted">{asset.license}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
