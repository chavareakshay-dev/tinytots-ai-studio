import { execFile } from "node:child_process";

export interface ToolStatus {
  name: string;
  command: string;
  available: boolean;
  version: string | null;
  error: string | null;
}

const VERSION_PATTERN = /(\d+\.\d+(?:\.\d+)?)/;

/**
 * Executes a binary with `-version` and reports whether it is usable.
 * Uses execFile (no shell) so configured paths cannot inject commands.
 */
export function probeTool(
  name: string,
  command: string,
  timeoutMs = 5_000,
): Promise<ToolStatus> {
  return new Promise((resolve) => {
    execFile(
      command,
      ["-version"],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          resolve({
            name,
            command,
            available: false,
            version: null,
            error: error.code === "ENOENT" ? "Binary not found on PATH." : error.message,
          });
          return;
        }

        const output = `${stdout}\n${stderr}`.trim();
        const match = output.match(VERSION_PATTERN);
        resolve({
          name,
          command,
          available: true,
          version: match ? match[1] : null,
          error: null,
        });
      },
    );
  });
}

export function probeFfmpeg(command = "ffmpeg"): Promise<ToolStatus> {
  return probeTool("FFmpeg", command);
}

export function probeFfprobe(command = "ffprobe"): Promise<ToolStatus> {
  return probeTool("FFprobe", command);
}

export interface VideoEngineStatus {
  ready: boolean;
  tools: ToolStatus[];
  hint: string;
}

export async function probeVideoEngine(options: {
  ffmpegPath?: string;
  ffprobePath?: string;
}): Promise<VideoEngineStatus> {
  const [ffmpeg, ffprobe] = await Promise.all([
    probeFfmpeg(options.ffmpegPath ?? "ffmpeg"),
    probeFfprobe(options.ffprobePath ?? "ffprobe"),
  ]);

  return {
    ready: ffmpeg.available && ffprobe.available,
    tools: [ffmpeg, ffprobe],
    hint:
      ffmpeg.available && ffprobe.available
        ? "FFmpeg and FFprobe are available. The background worker can render MP4 files."
        : "Install FFmpeg and FFprobe, or set FFMPEG_PATH / FFPROBE_PATH. Rendering is unavailable until then.",
  };
}
