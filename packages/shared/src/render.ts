import { JOB_STATUSES, type AspectRatio, type Resolution } from "./constants";

/**
 * Render pipeline metadata shared by the web app and the background worker.
 * The worker owns FFmpeg; nothing here runs in the browser.
 */

export const RENDER_FORMATS = ["mp4"] as const;
export type RenderFormat = (typeof RENDER_FORMATS)[number];

export const RENDER_STATUSES = JOB_STATUSES;
export type RenderStatus = (typeof RENDER_STATUSES)[number];

export const RENDER_STATUS_LABELS: Record<RenderStatus, string> = {
  PENDING: "Queued",
  PROCESSING: "Rendering",
  COMPLETED: "Ready",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

/** Terminal states can be retried while attempts remain. */
export function isTerminalRenderStatus(status: string): boolean {
  return status === "COMPLETED" || status === "FAILED" || status === "CANCELLED";
}

export function isActiveRenderStatus(status: string): boolean {
  return status === "PENDING" || status === "PROCESSING";
}

export const RENDER_LIMITS = {
  /** Only one queued/rendering job per project at a time. */
  activePerProject: 1,
  /** A job can be retried until it has been attempted this many times. */
  maxAttempts: 3,
  /** Worker scratch directories older than this are removed at startup. */
  scratchRetentionHours: 24,
} as const;

export const RENDER_SCENE_FALLBACK_SECONDS = 4;
export const RENDER_MIN_DURATION_SECONDS = 1;
export const RENDER_MAX_DURATION_SECONDS = 60;

type Dimensions = { width: number; height: number };

/**
 * Output dimensions. "720p"/"1080p" describe the short edge for vertical
 * projects and the long edge for landscape ones, matching common video sites.
 */
export const RESOLUTION_DIMENSIONS: Record<Resolution, Record<AspectRatio, Dimensions>> = {
  "720p": {
    "16:9": { width: 1280, height: 720 },
    "9:16": { width: 720, height: 1280 },
    "1:1": { width: 720, height: 720 },
  },
  "1080p": {
    "16:9": { width: 1920, height: 1080 },
    "9:16": { width: 1080, height: 1920 },
    "1:1": { width: 1080, height: 1080 },
  },
};

export function renderDimensions(resolution: string, aspectRatio: string): Dimensions {
  const resolutionKey = (resolution === "720p" ? "720p" : "1080p") as Resolution;
  const aspectKey = (
    aspectRatio === "9:16" || aspectRatio === "1:1" ? aspectRatio : "16:9"
  ) as AspectRatio;
  return RESOLUTION_DIMENSIONS[resolutionKey][aspectKey];
}

/** Safe, non-secret metadata stored alongside a rendering job. */
export type RenderJobMetadata = {
  engine?: "ffmpeg";
  aspectRatio?: string;
  width?: number;
  height?: number;
  sceneCount?: number;
  burnSubtitles?: boolean;
  includeMusic?: boolean;
  requestedAt?: string;
  startedAt?: string;
  completedAt?: string;
  outputBytes?: number;
  videoCodec?: string;
  audioCodec?: string;
  note?: string;
};

export function parseRenderJobMetadata(value: string | null): RenderJobMetadata {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as RenderJobMetadata) : {};
  } catch {
    return {};
  }
}
