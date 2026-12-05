import { getEnv } from "@/lib/env";
import { storageRoot } from "@/lib/storage";
import { startRenderWorker } from "@tinytots/video-engine/worker";

/**
 * Optional inline render worker for local development and E2E runs.
 *
 * Production deployments should run `npm run worker` as a separate process;
 * this hook is only active when WORKER_INLINE is true (the default outside
 * production). It is imported only from the Node runtime entry.
 */
const globalForWorker = globalThis as unknown as {
  __tinytotsInlineRenderWorker?: { stop: () => Promise<void> };
};

export async function registerNodeInstrumentation(): Promise<void> {
  const env = getEnv();
  if (!env.workerInline) return;
  if (globalForWorker.__tinytotsInlineRenderWorker) return;

  const handle = startRenderWorker({
    ffmpegPath: env.FFMPEG_PATH,
    storageDir: storageRoot(),
    pollIntervalMs: 2_000,
    workerId: `inline-${process.pid}`,
  });

  globalForWorker.__tinytotsInlineRenderWorker = handle;
  console.info("[render-worker] inline worker started (WORKER_INLINE).");
}
