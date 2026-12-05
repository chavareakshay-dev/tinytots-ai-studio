import { startRenderWorker } from "@tinytots/video-engine/worker";
import type { WorkerEnv } from "./env";

/**
 * Starts the polling render worker and wires Ctrl+C / SIGTERM to a graceful
 * stop. The loop survives page reloads and browser closure because it never
 * depends on the web process.
 */
export async function runWorker(env: WorkerEnv): Promise<void> {
  const worker = startRenderWorker({
    ffmpegPath: env.ffmpegPath,
    storageDir: env.storageDir,
    pollIntervalMs: env.pollIntervalMs,
    staleAfterMs: env.staleAfterMs,
    workerId: `${process.pid}`,
  });

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.info(`[render-worker] ${signal} received; requeueing the active job and stopping.`);
    await worker.stop();
    process.exitCode = 0;
  };

  process.once("SIGINT", () => void stop("SIGINT"));
  process.once("SIGTERM", () => void stop("SIGTERM"));

  await worker.done;
}
