import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import { access } from "node:fs/promises";
import path from "node:path";
import { buildConcatList, buildSrt, type RenderPlan, type RenderScenePlan } from "./plan";
import { mediaTime, spawnRunner, type CommandRunner } from "./ffmpeg";

export interface RenderPlanOptions {
  ffmpegPath: string;
  workDir: string;
  outputPath: string;
  runner?: CommandRunner;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface RenderResult {
  outputPath: string;
  bytes: number;
  durationSeconds: number;
  sceneFiles: number;
  burnedSubtitles: boolean;
  mixedMusic: boolean;
}

const SUBTITLE_STYLE =
  "FontName=Arial,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000," +
  "BorderStyle=1,Outline=1,Shadow=0,MarginV=48";

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function sceneArgs(
  plan: RenderPlan,
  scene: RenderScenePlan,
  index: number,
  imagePath: string | null,
  audioPath: string | null,
): string[] {
  const duration = scene.durationSeconds.toFixed(3);
  const width = plan.width;
  const height = plan.height;
  const fps = plan.fps;

  const args = ["-y", "-hide_banner", "-loglevel", "error", "-progress", "pipe:2", "-nostats"];

  if (imagePath) {
    args.push("-loop", "1", "-framerate", String(fps), "-i", imagePath);
  } else {
    args.push("-f", "lavfi", "-i", `color=c=0x0f172a:s=${width}x${height}:r=${fps}`);
  }

  if (audioPath) {
    args.push("-i", audioPath);
  } else {
    args.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
  }

  const filter = [
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,`,
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x0f172a,`,
    `setsar=1,fps=${fps},format=yuv420p[v];`,
    `[1:a]aresample=48000,apad=whole_dur=${duration},atrim=0:${duration},asetpts=N/SR/TB[a]`,
  ].join("");

  args.push(
    "-filter_complex",
    filter,
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-t",
    duration,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    `scene-${String(index).padStart(3, "0")}.mp4`,
  );

  return args;
}

/**
 * Renders a plan to a single MP4:
 *   1. one clip per scene (still image or colour card + narration/silence),
 *   2. lossless concat,
 *   3. optional music mix and subtitle burn-in.
 *
 * Everything runs server-side through FFmpeg. The function never fabricates a
 * file: a missing binary, missing input or non-zero exit rejects.
 */
export async function renderPlan(
  plan: RenderPlan,
  options: RenderPlanOptions,
): Promise<RenderResult> {
  if (plan.scenes.length === 0) {
    throw new Error("Cannot render a project with no scenes.");
  }

  const runner = options.runner ?? spawnRunner;
  const workDir = options.workDir;
  await mkdir(workDir, { recursive: true });
  await mkdir(path.dirname(options.outputPath), { recursive: true });

  const sceneFiles: string[] = [];
  const sceneTotal = plan.scenes.length;

  for (let index = 0; index < plan.scenes.length; index += 1) {
    const scene = plan.scenes[index]!;
    if (options.signal?.aborted) throw new Error("Render cancelled.");

    const imagePath = scene.imagePath && (await exists(scene.imagePath)) ? scene.imagePath : null;
    const audioPath = scene.audioPath && (await exists(scene.audioPath)) ? scene.audioPath : null;

    if (scene.imagePath && !imagePath) {
      console.warn(`[render] scene ${scene.orderIndex}: image file missing, using a colour card.`);
    }
    if (scene.audioPath && !audioPath) {
      console.warn(`[render] scene ${scene.orderIndex}: narration file missing, using silence.`);
    }

    const file = `scene-${String(index).padStart(3, "0")}.mp4`;
    const args = sceneArgs(plan, scene, index, imagePath, audioPath);

    await runner(options.ffmpegPath, args, {
      cwd: workDir,
      totalSeconds: scene.durationSeconds,
      signal: options.signal,
      onProgress: (percent) => {
        const share = (index + percent / 100) / sceneTotal;
        options.onProgress?.(Math.round(share * 70));
      },
    });

    sceneFiles.push(file);
  }

  await writeFile(path.join(workDir, "concat.txt"), buildConcatList(sceneFiles), "utf8");

  await runner(
    options.ffmpegPath,
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-progress",
      "pipe:2",
      "-nostats",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      "concat.txt",
      "-c",
      "copy",
      "concat.mp4",
    ],
    { cwd: workDir, totalSeconds: plan.totalDurationSeconds, signal: options.signal },
  );
  options.onProgress?.(78);

  const cues = plan.burnSubtitles ? buildSrt(plan) : "";
  const burnedSubtitles = cues.length > 0;
  if (burnedSubtitles) {
    await writeFile(path.join(workDir, "subtitles.srt"), cues, "utf8");
  }

  const mixedMusic = Boolean(plan.includeMusic && plan.musicPath);
  const subtitleFilter = burnedSubtitles
    ? `subtitles=subtitles.srt:force_style='${SUBTITLE_STYLE}'`
    : null;

  if (!mixedMusic && !subtitleFilter) {
    await copyFile(path.join(workDir, "concat.mp4"), options.outputPath);
    options.onProgress?.(100);
  } else if (mixedMusic && subtitleFilter) {
    await runner(
      options.ffmpegPath,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-progress",
        "pipe:2",
        "-nostats",
        "-i",
        "concat.mp4",
        "-stream_loop",
        "-1",
        "-i",
        plan.musicPath!,
        "-filter_complex",
        `[0:v]${subtitleFilter}[v];[1:a]volume=0.18[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=0[a]`,
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-t",
        mediaTime(plan.totalDurationSeconds),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        options.outputPath,
      ],
      {
        cwd: workDir,
        totalSeconds: plan.totalDurationSeconds,
        signal: options.signal,
        onProgress: (percent) => options.onProgress?.(78 + Math.round(percent * 0.22)),
      },
    );
  } else if (subtitleFilter) {
    await runner(
      options.ffmpegPath,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-progress",
        "pipe:2",
        "-nostats",
        "-i",
        "concat.mp4",
        "-vf",
        subtitleFilter,
        "-map",
        "0:v",
        "-map",
        "0:a",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        "-movflags",
        "+faststart",
        options.outputPath,
      ],
      {
        cwd: workDir,
        totalSeconds: plan.totalDurationSeconds,
        signal: options.signal,
        onProgress: (percent) => options.onProgress?.(78 + Math.round(percent * 0.22)),
      },
    );
  } else {
    await runner(
      options.ffmpegPath,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-progress",
        "pipe:2",
        "-nostats",
        "-i",
        "concat.mp4",
        "-stream_loop",
        "-1",
        "-i",
        plan.musicPath!,
        "-filter_complex",
        "[1:a]volume=0.18[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=0[a]",
        "-map",
        "0:v",
        "-map",
        "[a]",
        "-t",
        mediaTime(plan.totalDurationSeconds),
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        options.outputPath,
      ],
      {
        cwd: workDir,
        totalSeconds: plan.totalDurationSeconds,
        signal: options.signal,
        onProgress: (percent) => options.onProgress?.(78 + Math.round(percent * 0.22)),
      },
    );
  }

  const info = await stat(options.outputPath).catch(() => null);
  if (!info || info.size === 0) {
    throw new Error("FFmpeg finished without writing an output file.");
  }

  options.onProgress?.(100);

  return {
    outputPath: options.outputPath,
    bytes: info.size,
    durationSeconds: plan.totalDurationSeconds,
    sceneFiles: sceneFiles.length,
    burnedSubtitles,
    mixedMusic,
  };
}
