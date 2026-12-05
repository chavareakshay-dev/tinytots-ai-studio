import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { prisma, type RenderingJob } from "@tinytots/database";
import { parseRenderJobMetadata, RENDER_LIMITS } from "@tinytots/shared";
import { buildRenderPlan, type RenderPlan, type RenderSceneSource } from "./plan";
import { renderPlan, type RenderResult } from "./render";
import { probeFfmpeg, type ToolStatus } from "./probe";
import { resolveMediaPath } from "./paths";
import type { CommandRunner } from "./ffmpeg";

export interface RenderWorkerOptions {
  ffmpegPath: string;
  storageDir: string;
  pollIntervalMs?: number;
  staleAfterMs?: number;
  workerId?: string;
  runner?: CommandRunner;
  render?: (plan: RenderPlan, options: Parameters<typeof renderPlan>[1]) => Promise<RenderResult>;
  probe?: (command: string) => Promise<ToolStatus>;
  logger?: (message: string) => void;
  signal?: AbortSignal;
}

export interface RenderWorkerHandle {
  stop: () => Promise<void>;
  done: Promise<void>;
}

const DEFAULT_POLL_MS = 2_000;
const DEFAULT_STALE_MS = 5 * 60_000;

function defaultLogger(message: string): void {
  console.info(`[render-worker] ${message}`);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

function sanitizeMessage(error: unknown, storageDir: string): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replaceAll(storageDir, "<storage>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);
}

/**
 * A PROCESSING row with no recent heartbeat was left behind by a stopped
 * worker. It is returned to the queue. The heartbeat is refreshed every few
 * seconds, so a live worker is never disturbed.
 */
export async function recoverStaleRenderJobs(
  staleAfterMs = DEFAULT_STALE_MS,
): Promise<number> {
  const cutoff = new Date(Date.now() - staleAfterMs);
  const result = await prisma.renderingJob.updateMany({
    where: {
      status: "PROCESSING",
      OR: [
        { heartbeatAt: { lt: cutoff } },
        { heartbeatAt: null, startedAt: { lt: cutoff } },
      ],
    },
    data: {
      status: "PENDING",
      progress: 0,
      heartbeatAt: null,
      errorMessage: "Recovered after the previous worker stopped before finishing.",
    },
  });
  return result.count;
}

/**
 * Removes scratch directories left behind by a process that was killed before
 * its `finally` block ran. Only directories older than the retention window are
 * touched, so an in-flight render is never disturbed.
 */
export async function cleanupRenderScratch(
  storageDir: string,
  retentionHours = RENDER_LIMITS.scratchRetentionHours,
): Promise<number> {
  const root = path.join(storageDir, ".render-work");
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  const cutoff = Date.now() - retentionHours * 60 * 60_000;
  let removed = 0;

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(root, entry.name);
    const info = await stat(directory).catch(() => null);
    if (!info || info.mtimeMs >= cutoff) continue;
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
    removed += 1;
  }

  return removed;
}

/**
 * Claims the oldest queued job with a conditional update, so two workers can
 * never process the same row. Returns null when the queue is empty or another
 * worker won the race.
 */
export async function claimNextRenderJob(): Promise<RenderingJob | null> {
  const candidate = await prisma.renderingJob.findFirst({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!candidate) return null;

  const claimed = await prisma.renderingJob.updateMany({
    where: { id: candidate.id, status: "PENDING" },
    data: {
      status: "PROCESSING",
      progress: 0,
      startedAt: new Date(),
      heartbeatAt: new Date(),
      completedAt: null,
      errorMessage: null,
      attempts: { increment: 1 },
    },
  });
  if (claimed.count === 0) return null;

  return prisma.renderingJob.findUnique({ where: { id: candidate.id } });
}

async function buildPlanForJob(job: RenderingJob, storageDir: string): Promise<RenderPlan> {
  const project = await prisma.project.findFirst({
    where: { id: job.projectId, userId: job.userId, deletedAt: null },
    include: {
      scenes: {
        orderBy: { orderIndex: "asc" },
        include: {
          generatedImages: {
            where: { isSelected: true },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { filePath: true },
          },
          voiceover: { select: { filePath: true, durationSeconds: true } },
        },
      },
      audioAssets: {
        where: { kind: "MUSIC" },
        orderBy: { createdAt: "asc" },
        take: 1,
        select: { filePath: true },
      },
    },
  });

  if (!project) {
    throw new Error("The project for this render no longer exists.");
  }
  if (project.scenes.length === 0) {
    throw new Error("Add at least one storyboard scene before rendering.");
  }

  const metadata = parseRenderJobMetadata(job.metadataJson);

  const scenes: RenderSceneSource[] = project.scenes.map((scene) => {
    const imagePath = scene.generatedImages[0]?.filePath;
    const audioPath = scene.voiceover?.filePath;
    return {
      id: scene.id,
      orderIndex: scene.orderIndex,
      title: scene.title,
      narration: scene.narration,
      durationSeconds: scene.durationSeconds ?? scene.voiceover?.durationSeconds ?? null,
      imagePath: imagePath ? resolveMediaPath(storageDir, imagePath) : null,
      audioPath: audioPath ? resolveMediaPath(storageDir, audioPath) : null,
    };
  });

  const musicFile = project.audioAssets[0]?.filePath;

  return buildRenderPlan({
    jobId: job.id,
    projectId: project.id,
    projectTitle: project.title,
    resolution: job.resolution,
    aspectRatio: project.aspectRatio,
    scenes,
    musicPath: musicFile ? resolveMediaPath(storageDir, musicFile) : null,
    burnSubtitles: metadata.burnSubtitles !== false,
    includeMusic: metadata.includeMusic !== false,
  });
}

/**
 * Renders one claimed job. Cancellation is cooperative: the web app flips the
 * row to CANCELLED, this loop notices, aborts FFmpeg and keeps the status.
 */
export async function processRenderJob(
  jobId: string,
  options: RenderWorkerOptions,
): Promise<void> {
  const log = options.logger ?? defaultLogger;
  const render = options.render ?? renderPlan;
  const job = await prisma.renderingJob.findUnique({ where: { id: jobId } });
  if (!job || job.status !== "PROCESSING") return;

  const attempt = job.attempts;
  const outputRelative = `renders/${job.projectId}/${job.id}-a${attempt}.mp4`;
  const outputPath = resolveMediaPath(options.storageDir, outputRelative);
  const workDir = path.join(options.storageDir, ".render-work", `${job.id}-a${attempt}`);

  // A crashed attempt can leave a partial MP4 behind, and retries use a new
  // file name. Clear the file this attempt will write and the previous
  // attempt's file so an interrupted render does not leak storage.
  await rm(outputPath, { force: true }).catch(() => undefined);
  if (attempt > 1) {
    const previousPath = resolveMediaPath(
      options.storageDir,
      `renders/${job.projectId}/${job.id}-a${attempt - 1}.mp4`,
    );
    await rm(previousPath, { force: true }).catch(() => undefined);
  }

  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  options.signal?.addEventListener("abort", forwardAbort, { once: true });

  let cancelled = false;
  let lastWrite = 0;

  const writeProgress = async (percent: number) => {
    const now = Date.now();
    if (now - lastWrite < 1_000 && percent < 100) return;
    lastWrite = now;
    await prisma.renderingJob
      .updateMany({
        where: { id: job.id, status: "PROCESSING", attempts: attempt },
        data: {
          progress: Math.max(0, Math.min(99, Math.round(percent))),
          heartbeatAt: new Date(),
        },
      })
      .catch(() => undefined);
  };

  const poller = setInterval(() => {
    void (async () => {
      const current = await prisma.renderingJob
        .findUnique({ where: { id: job.id }, select: { status: true, attempts: true } })
        .catch(() => null);
      if (!current) return;
      // A retry starts a new attempt. Abort this one so an old process cannot
      // keep writing heartbeats or output after the row has moved on.
      if (current.status !== "PROCESSING" || current.attempts !== attempt) {
        cancelled = true;
        controller.abort();
        return;
      }
      await prisma.renderingJob
        .updateMany({
          where: { id: job.id, status: "PROCESSING", attempts: attempt },
          data: { heartbeatAt: new Date() },
        })
        .catch(() => undefined);
    })();
  }, 1_500);

  try {
    const ffmpeg = await (options.probe ?? probeFfmpeg)(options.ffmpegPath);
    if (!ffmpeg.available) {
      throw new Error(
        `FFmpeg is not available (${options.ffmpegPath}). Install FFmpeg or set FFMPEG_PATH, then retry the job.`,
      );
    }

    const plan = await buildPlanForJob(job, options.storageDir);
    log(
      `rendering ${job.id} · ${plan.scenes.length} scenes · ${plan.width}x${plan.height} · ${plan.totalDurationSeconds}s`,
    );

    const result = await render(plan, {
      ffmpegPath: options.ffmpegPath,
      workDir,
      outputPath,
      runner: options.runner,
      signal: controller.signal,
      onProgress: (percent) => {
        void writeProgress(percent);
      },
    });

    const metadata = {
      ...parseRenderJobMetadata(job.metadataJson),
      width: plan.width,
      height: plan.height,
      sceneCount: plan.scenes.length,
      outputBytes: result.bytes,
      videoCodec: "h264",
      audioCodec: "aac",
      completedAt: new Date().toISOString(),
    };

    const updated = await prisma.renderingJob.updateMany({
      where: { id: job.id, status: "PROCESSING", attempts: attempt },
      data: {
        status: "COMPLETED",
        progress: 100,
        outputPath: outputRelative,
        errorMessage: null,
        heartbeatAt: new Date(),
        completedAt: new Date(),
        metadataJson: JSON.stringify(metadata),
      },
    });

    if (updated.count === 0) {
      // The user cancelled while the final pass was finishing.
      await rm(outputPath, { force: true }).catch(() => undefined);
      log(`job ${job.id} finished after cancellation; output discarded`);
    } else {
      log(`job ${job.id} completed (${Math.round(result.bytes / 1024)} KB)`);
    }
  } catch (error) {
    await rm(outputPath, { force: true }).catch(() => undefined);

    if (cancelled) {
      // The web app already moved the row to CANCELLED. This update is
      // idempotent and only matches a row that is still ours.
      await prisma.renderingJob
        .updateMany({
          where: { id: job.id, status: "PROCESSING", attempts: attempt },
          data: {
            status: "CANCELLED",
            heartbeatAt: new Date(),
            completedAt: new Date(),
            errorMessage: null,
          },
        })
        .catch(() => undefined);
      log(`job ${job.id} cancelled`);
    } else if (options.signal?.aborted) {
      // The worker itself is stopping, not the user. Put the job back in the
      // queue so the restarted worker can render it from the start instead of
      // leaving it stuck in PROCESSING until the stale timeout.
      await prisma.renderingJob
        .updateMany({
          where: { id: job.id, status: "PROCESSING", attempts: attempt },
          data: {
            status: "PENDING",
            progress: 0,
            heartbeatAt: null,
            errorMessage: "Interrupted by worker shutdown; queued again.",
          },
        })
        .catch(() => undefined);
      log(`job ${job.id} requeued after worker shutdown`);
    } else {
      const message = sanitizeMessage(error, options.storageDir);
      await prisma.renderingJob
        .updateMany({
          where: { id: job.id, status: "PROCESSING", attempts: attempt },
          data: {
            status: "FAILED",
            errorMessage: message,
            heartbeatAt: new Date(),
            completedAt: new Date(),
          },
        })
        .catch(() => undefined);
      log(`job ${job.id} failed: ${message}`);
    }
  } finally {
    clearInterval(poller);
    options.signal?.removeEventListener("abort", forwardAbort);
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Long-running polling worker. `stop()` aborts the current render and waits for
 * the loop to exit. Jobs left PROCESSING by a crash are requeued on start.
 */
export function startRenderWorker(options: RenderWorkerOptions): RenderWorkerHandle {
  const log = options.logger ?? defaultLogger;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_MS;
  const controller = new AbortController();
  let stopped = false;

  const stopSignal = () => {
    stopped = true;
    controller.abort();
  };
  options.signal?.addEventListener("abort", stopSignal, { once: true });

  const done = (async () => {
    const recovered = await recoverStaleRenderJobs(options.staleAfterMs ?? DEFAULT_STALE_MS);
    if (recovered > 0) log(`requeued ${recovered} stale job(s)`);
    const cleaned = await cleanupRenderScratch(options.storageDir);
    if (cleaned > 0) log(`removed ${cleaned} stale scratch director${cleaned === 1 ? "y" : "ies"}`);
    log(`worker ${options.workerId ?? process.pid} started`);

    while (!stopped && !controller.signal.aborted) {
      let job: RenderingJob | null = null;
      try {
        job = await claimNextRenderJob();
      } catch (error) {
        log(`queue read failed: ${error instanceof Error ? error.message : String(error)}`);
      }

      if (job) {
        await processRenderJob(job.id, { ...options, signal: controller.signal });
        continue;
      }

      await sleep(pollIntervalMs, controller.signal);
    }

    options.signal?.removeEventListener("abort", stopSignal);
    log("worker stopped");
  })();

  return {
    stop: async () => {
      stopSignal();
      await done.catch(() => undefined);
    },
    done,
  };
}

export const RENDER_SCRATCH_RETENTION_HOURS = RENDER_LIMITS.scratchRetentionHours;
