"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AudioLines, LoaderCircle, Mic2, Play, Trash2 } from "lucide-react";
import { formatDuration, type VoicePreset } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { generateVoiceoverAction, deleteVoiceoverAction } from "../actions";

export type VoiceoverView = {
  id: string;
  provider: string;
  voiceId: string;
  mimeType: string | null;
  durationSeconds: number | null;
  status: string;
  text: string;
} | null;

export type VoiceSceneView = {
  id: string;
  orderIndex: number;
  title: string | null;
  narration: string | null;
  durationSeconds: number | null;
  voiceover: VoiceoverView;
  characters: Array<{ id: string; name: string; voiceId: string | null }>;
};

export function VoiceStudio({
  projectId,
  scenes,
  voices,
  provider,
}: {
  projectId: string;
  scenes: VoiceSceneView[];
  voices: VoicePreset[];
  provider: { id: string; name: string; isMock: boolean; availability: string; reason?: string } | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const withNarration = scenes.filter((scene) => scene.narration?.trim());
  const generated = scenes.filter((scene) => scene.voiceover).length;

  function generate(scene: VoiceSceneView) {
    setPendingId(scene.id);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("sceneId", scene.id);
      const result = await generateVoiceoverAction(null, formData);
      setPendingId(null);
      if (result.ok) {
        toast({
          title: "Narration ready",
          description: result.message,
          tone: result.isMock ? "default" : "success",
        });
        router.refresh();
      } else {
        toast({ title: "Could not generate narration", description: result.message, tone: "error" });
      }
    });
  }

  function remove(scene: VoiceSceneView) {
    setDeletingId(scene.id);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("sceneId", scene.id);
      const result = await deleteVoiceoverAction(null, formData);
      setDeletingId(null);
      if (result.ok) {
        toast({ title: "Narration removed", tone: "success" });
        router.refresh();
      } else {
        toast({ title: "Could not remove narration", description: result.message, tone: "error" });
      }
    });
  }

  return (
    <Card id="voice">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>Narration</CardTitle>
          <CardDescription>
            Generate a take per scene. The scene cast voice is used when one is assigned.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={provider?.isMock ? "warning" : provider ? "success" : "danger"}>
            {provider ? (provider.isMock ? "Mock tone" : provider.name) : "Unknown provider"}
          </Badge>
          <Badge tone={generated > 0 ? "success" : "outline"}>
            {generated} / {scenes.length} voiced
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {provider === null ? (
          <Alert tone="danger" title="AI_VOICE_PROVIDER is not recognised">
            Set it to <code>mock</code> or <code>piper</code>. No audio is substituted silently.
          </Alert>
        ) : provider.isMock ? (
          <Alert tone="warning" title="Mock narration is a tone, not speech">
            The mock voice provider writes a short Wave tone that follows the estimated reading time.
            It is labelled everywhere and never presented as real TTS.
          </Alert>
        ) : provider.availability !== "available" ? (
          <Alert tone="warning" title="Piper is configured but not ready">
            {provider.reason}
          </Alert>
        ) : (
          <Alert tone="info" title="Local Piper synthesis">
            Audio is generated on this server. The connector is implemented but has not been
            connectivity-verified on this machine.
          </Alert>
        )}

        {scenes.length === 0 ? (
          <EmptyState
            icon={AudioLines}
            title="No scenes to voice"
            description="Add a script or storyboard scenes first."
            className="border-0 bg-transparent py-6"
          />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {scenes.map((scene) => {
              const assigned = scene.characters.find((character) => character.voiceId);
              const voiceName = assigned
                ? (voices.find((voice) => voice.id === assigned.voiceId)?.name ?? assigned.voiceId)
                : "Default narrator";
              const isMockTake = scene.voiceover?.provider === "mock";
              const busy = pendingId === scene.id || deletingId === scene.id;

              return (
                <li key={scene.id} className="space-y-2.5 p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-foreground">
                        <span className="font-mono text-[11px] text-muted">#{scene.orderIndex}</span>{" "}
                        {scene.title || "Untitled scene"}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">
                        {scene.narration?.trim() || "No narration text yet."}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="outline">{voiceName}</Badge>
                      {scene.voiceover ? (
                        <Badge tone={isMockTake ? "warning" : "success"}>
                          {isMockTake ? "Mock tone" : "Audio"}
                          {scene.voiceover.durationSeconds
                            ? ` · ${formatDuration(scene.voiceover.durationSeconds)}`
                            : ""}
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  {scene.voiceover?.mimeType ? (
                    <audio
                      controls
                      preload="none"
                      src={`/api/media/voiceover/${scene.voiceover.id}`}
                      className="h-9 w-full max-w-md"
                    >
                      Your browser does not support audio playback.
                    </audio>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      intent="secondary"
                      onClick={() => generate(scene)}
                      disabled={busy || !scene.narration?.trim()}
                    >
                      {pendingId === scene.id ? (
                        <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                      ) : (
                        <Play className="size-3.5" aria-hidden />
                      )}
                      {scene.voiceover ? "Regenerate" : "Generate narration"}
                    </Button>
                    {scene.voiceover ? (
                      <Button
                        size="sm"
                        intent="danger-ghost"
                        onClick={() => remove(scene)}
                        disabled={busy}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                        Remove
                      </Button>
                    ) : null}
                    {!scene.narration?.trim() ? (
                      <a
                        href={`#scene-${scene.id}`}
                        className="text-[11px] font-medium text-accent hover:underline"
                      >
                        Add narration
                      </a>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {withNarration.length > 0 ? (
          <p className="flex items-center gap-1.5 text-[10px] text-muted">
            <Mic2 className="size-3" aria-hidden />
            {withNarration.length} scene{withNarration.length === 1 ? "" : "s"} with narration text.
            Timing updates the timeline preview.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
