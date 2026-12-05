import { spawn } from "node:child_process";

/**
 * A tiny injectable command runner. Production uses `spawnRunner`; tests pass a
 * fake so the whole pipeline can be exercised without FFmpeg installed.
 */
export interface RunCommandOptions {
  cwd: string;
  /** Expected media duration, used to turn FFmpeg's progress into a percent. */
  totalSeconds: number;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export type CommandRunner = (
  command: string,
  args: string[],
  options: RunCommandOptions,
) => Promise<void>;

export class RenderCommandError extends Error {
  readonly command: string;
  readonly exitCode: number | null;
  readonly stderrTail: string;

  constructor(message: string, command: string, exitCode: number | null, stderrTail: string) {
    super(message);
    this.name = "RenderCommandError";
    this.command = command;
    this.exitCode = exitCode;
    this.stderrTail = stderrTail;
  }
}

const TIME_PATTERN = /^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/;

/** Parses `out_time=00:01:02.500` (and `out_time_ms` in microseconds). */
export function parseProgressValue(key: string, value: string): number | null {
  if (key === "out_time") {
    const match = TIME_PATTERN.exec(value.trim());
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    return hours * 3600 + minutes * 60 + seconds;
  }

  if (key === "out_time_ms" || key === "out_time_us") {
    const micros = Number(value.trim());
    return Number.isFinite(micros) ? micros / 1_000_000 : null;
  }

  return null;
}

export function percentFor(seconds: number, totalSeconds: number): number {
  if (!Number.isFinite(seconds) || totalSeconds <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((seconds / totalSeconds) * 100)));
}

/**
 * Default runner. Uses spawn (never a shell) so configured binary paths and
 * media paths cannot inject commands. FFmpeg progress is read from stderr via
 * `-progress pipe:2` and forwarded as a percentage.
 */
export const spawnRunner: CommandRunner = (command, args, options) =>
  new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new RenderCommandError("Render cancelled.", command, null, ""));
      return;
    }

    const child = spawn(command, args, {
      cwd: options.cwd,
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    });

    let stderr = "";
    let buffered = "";
    let settled = false;
    let killedForAbort = false;

    const onAbort = () => {
      killedForAbort = true;
      child.kill("SIGKILL");
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    const cleanup = () => {
      options.signal?.removeEventListener("abort", onAbort);
    };

    child.stderr?.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderr = `${stderr}${text}`.slice(-12_000);
      buffered += text;

      let newline = buffered.indexOf("\n");
      while (newline >= 0) {
        const line = buffered.slice(0, newline).trim();
        buffered = buffered.slice(newline + 1);
        const separator = line.indexOf("=");
        if (separator > 0) {
          const seconds = parseProgressValue(
            line.slice(0, separator),
            line.slice(separator + 1),
          );
          if (seconds !== null) {
            options.onProgress?.(percentFor(seconds, options.totalSeconds));
          }
        }
        newline = buffered.indexOf("\n");
      }
    });

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new RenderCommandError(
          error.message,
          command,
          null,
          stderr.trim().slice(-4_000),
        ),
      );
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      cleanup();

      if (killedForAbort) {
        reject(new RenderCommandError("Render cancelled.", command, code, stderr.trim().slice(-4_000)));
        return;
      }

      if (code === 0) {
        resolve();
        return;
      }

      const tail = stderr.trim().slice(-4_000);
      reject(
        new RenderCommandError(
          `FFmpeg exited with code ${code ?? "unknown"}.${tail ? ` ${tail}` : ""}`,
          command,
          code,
          tail,
        ),
      );
    });
  });

export function mediaTime(seconds: number): string {
  return Math.max(0, seconds).toFixed(3);
}
