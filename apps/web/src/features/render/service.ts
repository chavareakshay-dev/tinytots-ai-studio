import {
  isActiveRenderStatus,
  parseRenderJobMetadata,
  RENDER_LIMITS,
  renderDimensions,
} from "@tinytots/shared";
import type { CreateRenderInput } from "@tinytots/validation";
import type { RenderingJob } from "@tinytots/database";
import { prisma } from "@/lib/db";
import { deleteStorageFile } from "@/lib/storage";
import { assertQuota } from "@/features/billing/service";

export class RenderServiceError extends Error {
  readonly code: "NOT_FOUND" | "LIMIT_REACHED" | "INVALID" | "UNAVAILABLE";

  constructor(
    code: "NOT_FOUND" | "LIMIT_REACHED" | "INVALID" | "UNAVAILABLE",
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "RenderServiceError";
    this.code = code;
  }
}

async function assertProject(userId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId, deletedAt: null },
    select: {
      id: true,
      title: true,
      resolution: true,
      aspectRatio: true,
      _count: { select: { scenes: true } },
    },
  });
  if (!project) throw new RenderServiceError("NOT_FOUND", "Project not found.");
  return project;
}

/**
 * Queues a render. The job is deliberately created even when FFmpeg is
 * missing: the worker then fails loudly with an actionable message instead of
 * pretending a video exists. The UI shows engine readiness before you queue.
 */
export async function createRenderJob(
  userId: string,
  projectId: string,
  input: CreateRenderInput,
): Promise<RenderingJob> {
  const project = await assertProject(userId, projectId);

  if (project._count.scenes === 0) {
    throw new RenderServiceError(
      "INVALID",
      "Add at least one storyboard scene before queuing a render.",
    );
  }

  const active = await prisma.renderingJob.count({
    where: { projectId, status: { in: ["PENDING", "PROCESSING"] } },
  });
  if (active >= RENDER_LIMITS.activePerProject) {
    throw new RenderServiceError(
      "LIMIT_REACHED",
      "This project already has a queued or rendering job. Wait for it to finish or cancel it.",
    );
  }

  const dimensions = renderDimensions(input.resolution, project.aspectRatio);

  await assertQuota(userId, "RENDER");

  return prisma.renderingJob.create({
    data: {
      projectId,
      userId,
      status: "PENDING",
      progress: 0,
      resolution: input.resolution,
      format: "mp4",
      metadataJson: JSON.stringify({
        engine: "ffmpeg",
        aspectRatio: project.aspectRatio,
        width: dimensions.width,
        height: dimensions.height,
        sceneCount: project._count.scenes,
        burnSubtitles: input.burnSubtitles,
        includeMusic: input.includeMusic,
        requestedAt: new Date().toISOString(),
        note: "Queued for the background worker. FFmpeg and FFprobe must be installed.",
      }),
    },
  });
}

export async function listProjectRenderJobs(
  userId: string,
  projectId: string,
  take = 8,
): Promise<RenderingJob[]> {
  await assertProject(userId, projectId);
  return prisma.renderingJob.findMany({
    where: { projectId, userId },
    orderBy: { createdAt: "desc" },
    take,
  });
}

export interface RenderJobWithProject {
  job: RenderingJob;
  projectTitle: string;
}

export async function listAllRenderJobs(
  userId: string,
  take = 50,
): Promise<RenderJobWithProject[]> {
  const jobs = await prisma.renderingJob.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
    include: { project: { select: { title: true } } },
  });
  return jobs.map(({ project, ...job }) => ({ job, projectTitle: project.title }));
}

export async function getRenderJob(userId: string, jobId: string): Promise<RenderingJob | null> {
  return prisma.renderingJob.findFirst({ where: { id: jobId, userId } });
}

/**
 * Cancellation is a status write. A running worker notices within ~1.5s,
 * aborts FFmpeg and discards the partial file.
 */
export async function cancelRenderJob(
  userId: string,
  jobId: string,
): Promise<RenderingJob> {
  const job = await getRenderJob(userId, jobId);
  if (!job) throw new RenderServiceError("NOT_FOUND", "Render job not found.");

  if (job.status === "COMPLETED") {
    throw new RenderServiceError("INVALID", "This render has already finished.");
  }
  if (job.status === "CANCELLED") return job;

  await prisma.renderingJob.updateMany({
    where: { id: job.id, status: { in: ["PENDING", "PROCESSING"] } },
    data: { status: "CANCELLED", completedAt: new Date(), heartbeatAt: new Date() },
  });

  return (await getRenderJob(userId, jobId)) ?? job;
}

export async function retryRenderJob(userId: string, jobId: string): Promise<RenderingJob> {
  const job = await getRenderJob(userId, jobId);
  if (!job) throw new RenderServiceError("NOT_FOUND", "Render job not found.");

  if (job.status !== "FAILED" && job.status !== "CANCELLED") {
    throw new RenderServiceError(
      "INVALID",
      "Only failed or cancelled renders can be retried.",
    );
  }
  if (job.attempts >= RENDER_LIMITS.maxAttempts) {
    throw new RenderServiceError(
      "LIMIT_REACHED",
      `This render has already been attempted ${job.attempts} times. Queue a new render instead.`,
    );
  }

  if (job.outputPath) await deleteStorageFile(job.outputPath).catch(() => undefined);

  return prisma.renderingJob.update({
    where: { id: job.id },
    data: {
      status: "PENDING",
      progress: 0,
      outputPath: null,
      errorMessage: null,
      startedAt: null,
      heartbeatAt: null,
      completedAt: null,
    },
  });
}

export async function deleteRenderJob(userId: string, jobId: string): Promise<void> {
  const job = await getRenderJob(userId, jobId);
  if (!job) throw new RenderServiceError("NOT_FOUND", "Render job not found.");

  if (job.status === "PROCESSING") {
    throw new RenderServiceError("INVALID", "Cancel this render before deleting it.");
  }

  await prisma.renderingJob.delete({ where: { id: job.id } });

  // Attempts use distinct file names, so remove every attempt this job may
  // have written, not only the last completed output.
  const files = new Set<string>();
  if (job.outputPath) files.add(job.outputPath);
  for (let attempt = 1; attempt <= job.attempts; attempt += 1) {
    files.add(`renders/${job.projectId}/${job.id}-a${attempt}.mp4`);
  }
  await Promise.all([...files].map((file) => deleteStorageFile(file).catch(() => undefined)));
}

export interface RenderSummary {
  total: number;
  active: number;
  completed: number;
  failed: number;
  lastCompletedAt: Date | null;
}

export async function getRenderSummary(userId: string): Promise<RenderSummary> {
  const jobs = await prisma.renderingJob.findMany({
    where: { userId },
    select: { status: true, completedAt: true },
  });

  return {
    total: jobs.length,
    active: jobs.filter((job) => isActiveRenderStatus(job.status)).length,
    completed: jobs.filter((job) => job.status === "COMPLETED").length,
    failed: jobs.filter((job) => job.status === "FAILED").length,
    lastCompletedAt:
      jobs
        .filter((job) => job.status === "COMPLETED" && job.completedAt)
        .sort((a, b) => (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0))[0]
        ?.completedAt ?? null,
  };
}

export function renderJobDimensions(job: RenderingJob): { width: number; height: number } | null {
  const metadata = parseRenderJobMetadata(job.metadataJson);
  if (metadata.width && metadata.height) {
    return { width: metadata.width, height: metadata.height };
  }
  return null;
}
