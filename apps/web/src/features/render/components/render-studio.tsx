"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Clapperboard,
  Download,
  Film,
  LoaderCircle,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import {
  formatDateTime,
  isActiveRenderStatus,
  RENDER_LIMITS,
  RENDER_STATUS_LABELS,
  RESOLUTIONS,
  type RenderStatus,
} from "@tinytots/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  cancelRenderAction,
  createRenderAction,
  deleteRenderAction,
  retryRenderAction,
  type RenderActionState,
} from "../actions";

export type RenderJobView = {
  id: string;
  status: string;
  progress: number;
  resolution: string;
  format: string;
  attempts: number;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

const TONES: Record<RenderStatus, "neutral" | "accent" | "success" | "danger" | "outline"> = {
  PENDING: "neutral",
  PROCESSING: "accent",
  COMPLETED: "success",
  FAILED: "danger",
  CANCELLED: "outline",
};

function statusTone(status: string) {
  return TONES[status as RenderStatus] ?? "outline";
}

function statusLabel(status: string) {
  return RENDER_STATUS_LABELS[status as RenderStatus] ?? status;
}

export function RenderStudio({
  projectId,
  projectResolution,
  jobs,
  engine,
}: {
  projectId: string;
  projectResolution: string;
  jobs: RenderJobView[];
  engine: { ready: boolean; hint: string; ffmpegVersion: string | null };
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const active = jobs.some((job) => isActiveRenderStatus(job.status));

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 3_000);
    return () => clearInterval(timer);
  }, [active, router]);

  function run(
    action: (previous: RenderActionState | null, formData: FormData) => Promise<RenderActionState>,
    formData: FormData,
    options: { success: string; failure: string; jobId?: string },
  ) {
    if (options.jobId) setBusyJobId(options.jobId);
    startTransition(async () => {
      const result = await action(null, formData);
      setBusyJobId(null);
      if (result.ok) {
        toast({ title: options.success, description: result.message, tone: "success" });
        router.refresh();
      } else {
        toast({
          title: options.failure,
          description: result.message,
          tone: "error",
        });
      }
    });
  }

  function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    run(createRenderAction, formData, {
      success: "Render queued",
      failure: "Could not queue render",
    });
  }

  function cancel(job: RenderJobView) {
    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("jobId", job.id);
    run(cancelRenderAction, formData, {
      success: "Render cancelled",
      failure: "Could not cancel render",
      jobId: job.id,
    });
  }

  function retry(job: RenderJobView) {
    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("jobId", job.id);
    run(retryRenderAction, formData, {
      success: "Render queued again",
      failure: "Could not retry render",
      jobId: job.id,
    });
  }

  function remove(job: RenderJobView) {
    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("jobId", job.id);
    run(deleteRenderAction, formData, {
      success: "Render removed",
      failure: "Could not remove render",
      jobId: job.id,
    });
  }

  return (
    <Card id="render">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle>Render &amp; export</CardTitle>
          <CardDescription>
            The background worker stitches scenes, narration and music into an MP4. It keeps
            running when this page is closed.
          </CardDescription>
        </div>
        <Badge tone={engine.ready ? "success" : "warning"}>
          <Film className="size-3" aria-hidden />
          {engine.ready ? "FFmpeg ready" : "FFmpeg missing"}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-4">
        {engine.ready ? (
          <Alert tone="success" title="Video engine available">
            {engine.ffmpegVersion ? `FFmpeg ${engine.ffmpegVersion} detected. ` : ""}
            Rendering runs server-side; no browser tab needs to stay open.
          </Alert>
        ) : (
          <Alert tone="warning" title="FFmpeg is not available yet">
            {engine.hint} Queued jobs fail with a clear error until it is installed; nothing is
            marked complete without a real MP4.
          </Alert>
        )}

        <form onSubmit={submitCreate} className="space-y-3 rounded-xl border border-border p-3.5">
          <input type="hidden" name="projectId" value={projectId} />
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <Field
              label="Resolution"
              htmlFor="render-resolution"
              hint="Vertical and square projects keep their aspect ratio."
            >
              <Select
                id="render-resolution"
                name="resolution"
                defaultValue={projectResolution}
                disabled={pending}
              >
                {RESOLUTIONS.map((resolution) => (
                  <option key={resolution} value={resolution}>
                    {resolution === "720p" ? "720p — faster" : "1080p — full quality"}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" disabled={pending} className="sm:mb-5">
              {pending && !busyJobId ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Clapperboard className="size-3.5" aria-hidden />
              )}
              Queue render
            </Button>
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-[11px] text-muted">
              <input
                type="checkbox"
                name="burnSubtitles"
                defaultChecked
                className="size-3.5 accent-[var(--color-primary)]"
              />
              Burn on-screen captions
            </label>
            <label className="flex items-center gap-2 text-[11px] text-muted">
              <input
                type="checkbox"
                name="includeMusic"
                defaultChecked
                className="size-3.5 accent-[var(--color-primary)]"
              />
              Mix the first music track
            </label>
          </div>

          <p className="text-[10px] leading-relaxed text-muted">
            Scenes with a real selected still use that image. Mock placeholders render as a plain
            colour card with narration and subtitles. Sound effects are not placed on the timeline
            yet; only the first music track is mixed.
          </p>
        </form>

        {jobs.length === 0 ? (
          <EmptyState
            icon={Film}
            title="No renders yet"
            description="Queue a render to produce an MP4 from the current storyboard."
            className="border-0 bg-transparent py-6"
          />
        ) : (
          <ul className="space-y-2">
            {jobs.map((job) => {
              const activeJob = isActiveRenderStatus(job.status);
              const canRetry =
                (job.status === "FAILED" || job.status === "CANCELLED") &&
                job.attempts < RENDER_LIMITS.maxAttempts;
              return (
                <li key={job.id} className="space-y-2.5 rounded-xl border border-border p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-foreground">
                        <Badge tone={statusTone(job.status)}>{statusLabel(job.status)}</Badge>
                        <span className="font-mono text-[10px] text-muted">
                          {job.resolution} · {job.format.toUpperCase()}
                        </span>
                      </p>
                      <p className="mt-1 text-[10px] text-muted">
                        Queued {formatDateTime(job.createdAt)}
                        {job.completedAt ? ` · Finished ${formatDateTime(job.completedAt)}` : ""} ·
                        Attempt {job.attempts}/{RENDER_LIMITS.maxAttempts}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {job.status === "COMPLETED" ? (
                        <a
                          href={`/api/media/render/${job.id}`}
                          download
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
                        >
                          <Download className="size-3.5" aria-hidden />
                          Download MP4
                        </a>
                      ) : null}
                      {activeJob ? (
                        <Button
                          size="sm"
                          intent="secondary"
                          onClick={() => cancel(job)}
                          disabled={pending || busyJobId === job.id}
                        >
                          <Square className="size-3.5" aria-hidden />
                          Cancel
                        </Button>
                      ) : null}
                      {canRetry ? (
                        <Button
                          size="sm"
                          intent="secondary"
                          onClick={() => retry(job)}
                          disabled={pending || busyJobId === job.id}
                        >
                          <RotateCcw className="size-3.5" aria-hidden />
                          Retry
                        </Button>
                      ) : null}
                      {!activeJob ? (
                        <Button
                          size="sm"
                          intent="danger-ghost"
                          onClick={() => remove(job)}
                          disabled={pending || busyJobId === job.id}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div
                      className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={job.progress}
                      aria-label={`Render progress ${job.progress}%`}
                    >
                      <div
                        className={
                          job.status === "FAILED"
                            ? "h-full rounded-full bg-danger/70"
                            : job.status === "COMPLETED"
                              ? "h-full rounded-full bg-success"
                              : "h-full rounded-full bg-accent transition-[width] duration-500"
                        }
                        style={{ width: `${Math.max(2, job.progress)}%` }}
                      />
                    </div>
                    <p className="text-right font-mono text-[10px] text-muted">{job.progress}%</p>
                  </div>

                  {job.errorMessage ? (
                    <p className="rounded-lg border border-danger/25 bg-danger-soft px-2.5 py-2 text-[11px] leading-relaxed text-foreground">
                      {job.errorMessage}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
