"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clapperboard, LoaderCircle, Play, Trash2 } from "lucide-react";
import { formatDuration } from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { createMotionPlanAction, deleteMotionPlanAction } from "../actions";

export type MotionPlanView = {
  id: string;
  status: string;
  provider: string;
  prompt: string | null;
  durationSeconds: number | null;
  metadataJson: string | null;
  createdAt: string;
};

export type AnimationSceneView = {
  id: string;
  orderIndex: number;
  title: string | null;
  animationInstruction: string | null;
  videos: MotionPlanView[];
};

export function AnimationStudio({
  projectId,
  scenes,
  provider,
}: {
  projectId: string;
  scenes: AnimationSceneView[];
  provider: { id: string; name: string; isMock: boolean; availability: string; reason?: string } | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function plan(scene: AnimationSceneView) {
    setPendingId(scene.id);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("sceneId", scene.id);
      const result = await createMotionPlanAction(null, formData);
      setPendingId(null);
      if (result.ok) {
        toast({
          title: result.isMock ? "Mock motion plan saved" : "Motion plan saved",
          description: result.message,
          tone: result.isMock ? "default" : "success",
        });
        router.refresh();
      } else {
        toast({ title: "Could not plan motion", description: result.message, tone: "error" });
      }
    });
  }

  function remove(scene: AnimationSceneView) {
    setPendingId(scene.id);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", projectId);
      formData.set("sceneId", scene.id);
      const result = await deleteMotionPlanAction(null, formData);
      setPendingId(null);
      if (result.ok) {
        toast({ title: "Motion plan removed", tone: "success" });
        router.refresh();
      } else {
        toast({ title: "Could not remove plan", description: result.message, tone: "error" });
      }
    });
  }

  const planned = scenes.filter((scene) => scene.videos.some((video) => video.status === "SIMULATED"));

  return (
    <Card id="animation">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>Animation</CardTitle>
          <CardDescription>
            The motion-provider interface is wired up. The current provider records a plan only; it
            does not fabricate a video file.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={provider ? (provider.isMock ? "warning" : "success") : "danger"}>
            {provider ? (provider.isMock ? "Mock interface" : provider.name) : "Unknown provider"}
          </Badge>
          <Badge tone={planned.length > 0 ? "success" : "outline"}>
            {planned.length} / {scenes.length} planned
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {provider === null ? (
          <Alert tone="danger" title="AI_VIDEO_PROVIDER is not recognised">
            Set it to <code>mock</code>. No animation is substituted silently.
          </Alert>
        ) : (
          <Alert tone="warning" title="No video is produced in this phase">
            Mock plans store the prompt, duration and provider metadata. There is no
            image-to-video provider yet; the render worker uses each scene&apos;s selected still. A
            plan is never shown as a finished clip.
          </Alert>
        )}

        {scenes.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-3 text-[11px] text-muted">
            Add scenes to create motion plans.
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {scenes.map((scene) => {
              const video = scene.videos.find((item) => item.status === "SIMULATED") ?? null;
              const busy = pendingId === scene.id;
              return (
                <li key={scene.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-medium text-foreground">
                      <span className="font-mono text-[11px] text-muted">#{scene.orderIndex}</span>{" "}
                      {scene.title || "Untitled scene"}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[10px] text-muted">
                      {scene.animationInstruction?.trim() || "No animation note; the scene description is used."}
                    </p>
                    {video ? (
                      <p className="mt-1 text-[10px] text-warning">
                        Simulated plan only · {video.durationSeconds ? formatDuration(video.durationSeconds) : "—"} ·{" "}
                        {new Date(video.createdAt).toLocaleString()}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      intent="secondary"
                      onClick={() => plan(scene)}
                      disabled={busy}
                    >
                      {busy ? (
                        <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                      ) : (
                        <Play className="size-3.5" aria-hidden />
                      )}
                      {video ? "Re-plan" : "Plan motion"}
                    </Button>
                    {video ? (
                      <Button
                        size="icon-sm"
                        intent="danger-ghost"
                        onClick={() => remove(scene)}
                        disabled={busy}
                        aria-label={`Remove motion plan for scene ${scene.orderIndex}`}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <p className="flex items-center gap-1.5 text-[10px] text-muted">
          <Clapperboard className="size-3" aria-hidden />
          Plans are stored in <span className="font-mono">GeneratedVideo</span> with status{" "}
          <span className="font-mono">SIMULATED</span>.
        </p>
      </CardContent>
    </Card>
  );
}
