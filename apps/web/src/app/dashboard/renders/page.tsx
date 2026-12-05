import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Download, Film, LoaderCircle, TriangleAlert } from "lucide-react";
import {
  formatDateTime,
  RENDER_STATUS_LABELS,
  type RenderStatus,
} from "@tinytots/shared";
import { requireUser } from "@/lib/auth/authorization";
import { getVideoEngineStatus } from "@/lib/system";
import { getRenderSummary, listAllRenderJobs } from "@/features/render/service";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Renders" };
export const dynamic = "force-dynamic";

const TONES: Record<RenderStatus, "neutral" | "accent" | "success" | "danger" | "outline"> = {
  PENDING: "neutral",
  PROCESSING: "accent",
  COMPLETED: "success",
  FAILED: "danger",
  CANCELLED: "outline",
};

export default async function RendersPage() {
  const user = await requireUser();
  const [engine, summary, rows] = await Promise.all([
    getVideoEngineStatus(),
    getRenderSummary(user.id),
    listAllRenderJobs(user.id),
  ]);
  const ffmpeg = engine.tools.find((tool) => tool.name === "FFmpeg");

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Studio</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          Renders
        </h1>
        <p className="mt-1 text-[13px] text-muted">
          Export jobs across every project. The worker keeps rendering after you close the browser.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Video engine</CardDescription>
            <CardTitle className="flex items-center gap-2 text-base">
              <Film className="size-4 text-accent" aria-hidden />
              {engine.ready ? `FFmpeg ${ffmpeg?.version ?? ""}`.trim() : "Not available"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge tone={engine.ready ? "success" : "warning"}>
              {engine.ready ? "Ready to render" : "Install FFmpeg"}
            </Badge>
            <p className="mt-2 text-[10px] leading-relaxed text-muted">{engine.hint}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active jobs</CardDescription>
            <CardTitle className="text-2xl">{summary.active}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[10px] text-muted">
              {summary.total} job{summary.total === 1 ? "" : "s"} in total.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Completed</CardDescription>
            <CardTitle className="text-2xl">{summary.completed}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[10px] text-muted">
              {summary.lastCompletedAt
                ? `Last finished ${formatDateTime(summary.lastCompletedAt)}.`
                : "No finished renders yet."}
            </p>
          </CardContent>
        </Card>
      </div>

      {!engine.ready ? (
        <Alert tone="warning" title="FFmpeg is not installed here">
          Queued jobs fail with an explicit error instead of producing a fake file. Install FFmpeg and
          set <code>FFMPEG_PATH</code> / <code>FFPROBE_PATH</code>, then retry the job from its
          project page.
        </Alert>
      ) : (
        <Alert tone="success" title="Background rendering is available">
          Jobs are claimed by the worker, survive page reloads and store their status in the
          database. Mock stills render as colour cards; only the first music track is mixed.
        </Alert>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={Film}
          title="No renders yet"
          description="Open a project and queue a render from the Render & export section."
          action={
            <Link href="/dashboard/projects" className={buttonVariants({ size: "sm" })}>
              Browse projects
            </Link>
          }
        />
      ) : (
        <ul className="space-y-2">
          {rows.map(({ job, projectTitle }) => (
            <li
              key={job.id}
              className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3.5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={TONES[job.status as RenderStatus] ?? "outline"}>
                    {job.status === "PROCESSING" ? (
                      <LoaderCircle className="size-2.5 animate-spin" aria-hidden />
                    ) : null}
                    {RENDER_STATUS_LABELS[job.status as RenderStatus] ?? job.status}
                  </Badge>
                  <p className="truncate text-[12px] font-medium text-foreground">{projectTitle}</p>
                  <span className="font-mono text-[10px] text-muted">
                    {job.resolution} · {job.format.toUpperCase()}
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-muted">
                  Queued {formatDateTime(job.createdAt)} · attempt {job.attempts} · {job.progress}%
                  {job.completedAt ? ` · finished ${formatDateTime(job.completedAt)}` : ""}
                </p>
                {job.errorMessage ? (
                  <p className="mt-1.5 flex items-start gap-1.5 text-[10px] leading-relaxed text-danger">
                    <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
                    {job.errorMessage}
                  </p>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {job.status === "COMPLETED" ? (
                  <a
                    href={`/api/media/render/${job.id}`}
                    download
                    className={buttonVariants({ intent: "secondary", size: "sm" })}
                  >
                    <Download className="size-3.5" aria-hidden />
                    MP4
                  </a>
                ) : null}
                <Link
                  href={`/dashboard/projects/${job.projectId}#render`}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                >
                  Open project
                  <ArrowRight className="size-3" aria-hidden />
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
