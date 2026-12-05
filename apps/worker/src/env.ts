import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { resolveStorageDir } from "@tinytots/video-engine";

export interface WorkerEnv {
  databaseUrl: string;
  ffmpegPath: string;
  ffprobePath: string;
  storageDir: string;
  pollIntervalMs: number;
  staleAfterMs: number;
}

/**
 * Loads the repository `.env` before the Prisma client is imported. The web
 * app does the same through Next; the worker is a plain Node process.
 */
export function loadWorkerEnv(): WorkerEnv {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = path.resolve(here, "../../..");

  config({ path: path.join(root, ".env") });

  const storageDir = resolveStorageDir(process.env.STORAGE_DIR ?? "./storage", root);
  const pollIntervalMs = Number(process.env.WORKER_POLL_MS ?? 2_000);
  const staleAfterMs = Number(process.env.WORKER_STALE_MS ?? 300_000);

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for the render worker (see .env.example).");
  }

  return {
    databaseUrl: process.env.DATABASE_URL,
    ffmpegPath: process.env.FFMPEG_PATH || "ffmpeg",
    ffprobePath: process.env.FFPROBE_PATH || "ffprobe",
    storageDir,
    pollIntervalMs: Number.isFinite(pollIntervalMs) && pollIntervalMs > 250 ? pollIntervalMs : 2_000,
    staleAfterMs:
      Number.isFinite(staleAfterMs) && staleAfterMs >= 60_000 ? staleAfterMs : 300_000,
  };
}
