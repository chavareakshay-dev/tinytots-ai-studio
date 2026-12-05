import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { access, mkdir, readdir, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { storageRoot } from "@/lib/storage";
import {
  cancelRenderJob,
  createRenderJob,
  deleteRenderJob,
  RenderServiceError,
  retryRenderJob,
} from "@/features/render/service";
import {
  claimNextRenderJob,
  cleanupRenderScratch,
  processRenderJob,
  recoverStaleRenderJobs,
} from "@tinytots/video-engine/worker";
import { createTestProject, createTestUser, resetDatabase } from "./helpers";

async function setup(options: { scenes?: number; aspectRatio?: string } = {}) {
  const user = await createTestUser();
  const project = await createTestProject(user.id, "Render Test");
  if (options.aspectRatio) {
    await prisma.project.update({
      where: { id: project.id },
      data: { aspectRatio: options.aspectRatio },
    });
  }
  const sceneCount = options.scenes ?? 1;
  for (let index = 1; index <= sceneCount; index += 1) {
    await prisma.scene.create({
      data: {
        projectId: project.id,
        orderIndex: index,
        title: `Scene ${index}`,
        narration: `Narration for scene ${index}.`,
        durationSeconds: 3,
      },
    });
  }
  return { user, project };
}

function input(projectId: string) {
  return {
    projectId,
    resolution: "720p" as const,
    burnSubtitles: true,
    includeMusic: true,
  };
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(async () => {
  await rm(path.resolve(storageRoot()), { recursive: true, force: true }).catch(() => undefined);
});

describe("render service · queue", () => {
  it("queues a job with safe metadata and project dimensions", async () => {
    const { user, project } = await setup({ aspectRatio: "9:16" });

    const job = await createRenderJob(user.id, project.id, input(project.id));

    expect(job.status).toBe("PENDING");
    expect(job.resolution).toBe("720p");
    expect(job.format).toBe("mp4");
    const metadata = JSON.parse(job.metadataJson ?? "{}") as {
      width?: number;
      height?: number;
      burnSubtitles?: boolean;
      sceneCount?: number;
    };
    expect(metadata).toMatchObject({
      width: 720,
      height: 1280,
      burnSubtitles: true,
      sceneCount: 1,
    });
  });

  it("rejects an empty project and a second active job", async () => {
    const { user, project } = await setup({ scenes: 0 });

    await expect(createRenderJob(user.id, project.id, input(project.id))).rejects.toMatchObject({
      code: "INVALID",
    });

    await prisma.scene.create({
      data: { projectId: project.id, orderIndex: 1, durationSeconds: 4 },
    });
    await createRenderJob(user.id, project.id, input(project.id));

    await expect(createRenderJob(user.id, project.id, input(project.id))).rejects.toMatchObject({
      code: "LIMIT_REACHED",
    });
  });

  it("does not let another user queue a render for the project", async () => {
    const { project } = await setup();
    const stranger = await createTestUser();

    await expect(
      createRenderJob(stranger.id, project.id, input(project.id)),
    ).rejects.toBeInstanceOf(RenderServiceError);
  });
});

describe("render service · lifecycle", () => {
  it("cancels, retries and deletes a job, removing its output file", async () => {
    const { user, project } = await setup();
    const job = await createRenderJob(user.id, project.id, input(project.id));

    const cancelled = await cancelRenderJob(user.id, job.id);
    expect(cancelled.status).toBe("CANCELLED");

    const retried = await retryRenderJob(user.id, job.id);
    expect(retried.status).toBe("PENDING");
    expect(retried.progress).toBe(0);

    const output = `renders/${project.id}/${job.id}-a1.mp4`;
    await mkdir(path.dirname(path.resolve(storageRoot(), output)), { recursive: true });
    await writeFile(path.resolve(storageRoot(), output), Buffer.from("partial"));
    await prisma.renderingJob.update({
      where: { id: job.id },
      data: { status: "FAILED", attempts: 1, outputPath: output },
    });

    await deleteRenderJob(user.id, job.id);
    expect(await prisma.renderingJob.findUnique({ where: { id: job.id } })).toBeNull();
    await expect(access(path.resolve(storageRoot(), output))).rejects.toThrow();
  });

  it("stops retrying after the attempt limit", async () => {
    const { user, project } = await setup();
    const job = await createRenderJob(user.id, project.id, input(project.id));
    await prisma.renderingJob.update({
      where: { id: job.id },
      data: { status: "FAILED", attempts: 3 },
    });

    await expect(retryRenderJob(user.id, job.id)).rejects.toMatchObject({
      code: "LIMIT_REACHED",
    });
  });
});

describe("render worker", () => {
  it("claims a queued job and stores a completed output", async () => {
    const { user, project } = await setup();
    const job = await createRenderJob(user.id, project.id, input(project.id));

    const claimed = await claimNextRenderJob();
    expect(claimed?.id).toBe(job.id);
    expect(claimed?.status).toBe("PROCESSING");
    expect(claimed?.attempts).toBe(1);

    const storageDir = path.join(storageRoot(), "worker-test");
    let renderedPlan: { scenes: unknown[]; width: number; height: number } | null = null;

    await processRenderJob(job.id, {
      ffmpegPath: "ffmpeg",
      storageDir,
      probe: async () => ({
        name: "FFmpeg",
        command: "ffmpeg",
        available: true,
        version: "9.1",
        error: null,
      }),
      render: async (plan, options) => {
        renderedPlan = plan;
        await mkdir(path.dirname(options.outputPath), { recursive: true });
        await writeFile(options.outputPath, Buffer.from("fake-mp4"));
        options.onProgress?.(100);
        return {
          outputPath: options.outputPath,
          bytes: 8,
          durationSeconds: plan.totalDurationSeconds,
          sceneFiles: plan.scenes.length,
          burnedSubtitles: true,
          mixedMusic: false,
        };
      },
      logger: () => undefined,
    });

    const finished = await prisma.renderingJob.findUnique({ where: { id: job.id } });
    expect(finished?.status).toBe("COMPLETED");
    expect(finished?.progress).toBe(100);
    expect(finished?.outputPath).toBe(`renders/${project.id}/${job.id}-a1.mp4`);
    expect(renderedPlan).not.toBeNull();
    expect(renderedPlan!.scenes).toHaveLength(1);
  });

  it("fails loudly when FFmpeg is unavailable", async () => {
    const { user, project } = await setup();
    const job = await createRenderJob(user.id, project.id, input(project.id));
    await claimNextRenderJob();

    await processRenderJob(job.id, {
      ffmpegPath: "ffmpeg",
      storageDir: path.join(storageRoot(), "worker-test"),
      probe: async () => ({
        name: "FFmpeg",
        command: "ffmpeg",
        available: false,
        version: null,
        error: "Binary not found on PATH.",
      }),
      logger: () => undefined,
    });

    const failed = await prisma.renderingJob.findUnique({ where: { id: job.id } });
    expect(failed?.status).toBe("FAILED");
    expect(failed?.errorMessage).toMatch(/FFmpeg is not available/i);
  });

  it("cancels a running render and keeps the cancelled status", async () => {
    const { user, project } = await setup();
    const job = await createRenderJob(user.id, project.id, input(project.id));
    await claimNextRenderJob();

    const running = processRenderJob(job.id, {
      ffmpegPath: "ffmpeg",
      storageDir: path.join(storageRoot(), "worker-test"),
      probe: async () => ({
        name: "FFmpeg",
        command: "ffmpeg",
        available: true,
        version: "9.1",
        error: null,
      }),
      render: async (_plan, options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("Render cancelled.")),
            { once: true },
          );
        }),
      logger: () => undefined,
    });

    await new Promise((resolve) => setTimeout(resolve, 200));
    await prisma.renderingJob.update({
      where: { id: job.id },
      data: { status: "CANCELLED", completedAt: new Date() },
    });

    await running;

    const cancelled = await prisma.renderingJob.findUnique({ where: { id: job.id } });
    expect(cancelled?.status).toBe("CANCELLED");
    expect(cancelled?.errorMessage).toBeNull();
  });

  it("requeues the active job when the worker stops", async () => {
    const { user, project } = await setup();
    const job = await createRenderJob(user.id, project.id, input(project.id));
    await claimNextRenderJob();

    const controller = new AbortController();
    const running = processRenderJob(job.id, {
      ffmpegPath: "ffmpeg",
      storageDir: path.join(storageRoot(), "worker-test"),
      signal: controller.signal,
      probe: async () => ({
        name: "FFmpeg",
        command: "ffmpeg",
        available: true,
        version: "9.1",
        error: null,
      }),
      render: async (_plan, options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("Render stopped.")),
            { once: true },
          );
        }),
      logger: () => undefined,
    });

    await new Promise((resolve) => setTimeout(resolve, 200));
    controller.abort();
    await running;

    const row = await prisma.renderingJob.findUnique({ where: { id: job.id } });
    expect(row?.status).toBe("PENDING");
    expect(row?.attempts).toBe(1);
    expect(row?.errorMessage).toMatch(/worker shutdown/i);
  });

  it("requeues a PROCESSING job with an old heartbeat", async () => {
    const { user, project } = await setup();
    const job = await createRenderJob(user.id, project.id, input(project.id));
    await prisma.renderingJob.update({
      where: { id: job.id },
      data: {
        status: "PROCESSING",
        startedAt: new Date(Date.now() - 60 * 60_000),
        heartbeatAt: new Date(Date.now() - 60 * 60_000),
      },
    });

    const recovered = await recoverStaleRenderJobs(60_000);
    expect(recovered).toBe(1);

    const row = await prisma.renderingJob.findUnique({ where: { id: job.id } });
    expect(row?.status).toBe("PENDING");
  });

  it("removes only stale worker scratch directories", async () => {
    const storageDir = path.join(storageRoot(), "worker-test");
    const root = path.join(storageDir, ".render-work");
    const stale = path.join(root, "stale-job");
    const fresh = path.join(root, "fresh-job");
    await mkdir(stale, { recursive: true });
    await mkdir(fresh, { recursive: true });
    const old = new Date(Date.now() - 48 * 60 * 60_000);
    await utimes(stale, old, old);

    const removed = await cleanupRenderScratch(storageDir, 24);

    expect(removed).toBe(1);
    expect(await readdir(root)).toEqual(["fresh-job"]);
  });
});
