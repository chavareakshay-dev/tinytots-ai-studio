/**
 * Opt-in Phase 5 real-render verification harness.
 *
 * This file is skipped in the normal suite: it requires real FFmpeg/FFprobe
 * binaries and takes longer than a unit test. Run it explicitly:
 *
 *   $env:FFMPEG_PATH="...\\ffmpeg.exe"
 *   $env:FFPROBE_PATH="...\\ffprobe.exe"
 *   npm test -- src/__tests__/phase5.real-verify.test.ts
 *
 * Fixtures (solid-colour PNGs, sine-wave WAVs) are locally generated test
 * inputs, not AI output. The rendered MP4 is produced by the real pipeline.
 */
import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { access, copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { storageRoot } from "@/lib/storage";
import { claimNextRenderJob, processRenderJob } from "@tinytots/video-engine/worker";
import {
  cancelRenderJob,
  createRenderJob,
  retryRenderJob,
} from "@/features/render/service";
import { createTestProject, createTestUser } from "./helpers";

const exec = promisify(execFile);
const FFMPEG = process.env.FFMPEG_PATH ?? "";
const FFPROBE = process.env.FFPROBE_PATH ?? "";
const ARTIFACTS = path.join(
  process.env.TEMP ?? process.env.TMP ?? ".",
  "opencode",
  "phase5-verify",
  "artifacts",
);

// This suite needs real binaries. It is skipped in the normal run and is
// executed explicitly with FFMPEG_PATH/FFPROBE_PATH set. A placeholder such as
// "ffmpeg" (the app default) is not a usable absolute path, so it stays skipped.
const realBinaries =
  Boolean(FFMPEG && FFPROBE) &&
  FFMPEG !== "ffmpeg" &&
  FFPROBE !== "ffprobe" &&
  existsSync(FFMPEG) &&
  existsSync(FFPROBE);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ffmpeg(args: string[]): Promise<string> {
  const { stderr } = await exec(FFMPEG, args, { maxBuffer: 32 * 1024 * 1024 });
  return stderr;
}

async function makeFixture(name: string, args: string[]): Promise<string> {
  const file = path.join(runDir, name);
  await ffmpeg(["-y", "-hide_banner", "-loglevel", "error", ...args, file]);
  return file;
}

async function ffprobeJson(file: string) {
  const { stdout } = await exec(
    FFPROBE,
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration,size,format_name",
      "-show_entries",
      "stream=codec_name,codec_type,width,height,sample_rate,channels",
      "-of",
      "json",
      file,
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  return JSON.parse(stdout) as {
    streams: Array<{
      codec_name: string;
      codec_type: string;
      width?: number;
      height?: number;
      sample_rate?: string;
      channels?: number;
    }>;
    format: { duration: string; size: string; format_name: string };
  };
}

async function meanVolume(file: string, filter?: string): Promise<number> {
  const args = ["-hide_banner", "-i", file, "-map", "0:a"];
  args.push("-af", filter ? `${filter},volumedetect` : "volumedetect");
  args.push("-f", "null", "-");
  const stderr = await ffmpeg(args);
  const values = [...stderr.matchAll(/mean_volume:\s*(-?[\d.]+) dB/g)].map((m) =>
    Number(m[1]),
  );
  if (values.length === 0) throw new Error(`No mean_volume in output for ${file}`);
  return values[values.length - 1]!;
}

async function bottomLuma(file: string, crop: string): Promise<number> {
  const stderr = await ffmpeg([
    "-hide_banner",
    "-ss",
    "2",
    "-i",
    file,
    "-frames:v",
    "1",
    "-vf",
    `crop=${crop},signalstats,metadata=print`,
    "-f",
    "null",
    "-",
  ]);
  const values = [...stderr.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
  if (values.length === 0) throw new Error(`No YAVG in output for ${file}`);
  return values[values.length - 1]!;
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

const runDir = path.join(storageRoot(), "phase5-verify", `run-${Date.now()}`);
const relative = (file: string) => path.relative(storageRoot(), file).split(path.sep).join("/");

describe.skipIf(!realBinaries)("phase 5 real render verification", () => {
  it("renders, mixes, burns subtitles, tracks progress, cancels and retries", async () => {
    await mkdir(runDir, { recursive: true });
    await mkdir(ARTIFACTS, { recursive: true });

    // --- Local test fixtures (not AI output) ---------------------------------
    const images = [
      await makeFixture("scene-1.png", [
        "-f",
        "lavfi",
        "-i",
        "color=c=0x1d3557:s=1280x720",
        "-frames:v",
        "1",
      ]),
      await makeFixture("scene-2.png", [
        "-f",
        "lavfi",
        "-i",
        "color=c=0x457b9d:s=1280x720",
        "-frames:v",
        "1",
      ]),
      await makeFixture("scene-3.png", [
        "-f",
        "lavfi",
        "-i",
        "color=c=0xe63946:s=1280x720",
        "-frames:v",
        "1",
      ]),
    ];
    const narration = [
      await makeFixture("narration-1.wav", [
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=8",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "pcm_s16le",
      ]),
      await makeFixture("narration-2.wav", [
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=554:duration=8",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "pcm_s16le",
      ]),
      await makeFixture("narration-3.wav", [
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=659:duration=8",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "pcm_s16le",
      ]),
    ];
    const music = await makeFixture("music-3000.wav", [
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=3000:duration=30",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-c:a",
      "pcm_s16le",
    ]);

    const labels = [
      "Once upon a time, a small fox looked up at the quiet moon and smiled.",
      "The moon smiled back and painted the forest in silver light.",
      "The fox curled up beneath the stars and dreamed of tomorrow's adventure.",
    ];

    // --- Real database rows consumed by the real plan builder ----------------
    const user = await createTestUser();
    const project = await createTestProject(user.id, "Phase 5 Real Verification");
    await prisma.project.update({
      where: { id: project.id },
      data: { aspectRatio: "16:9" },
    });

    for (let index = 0; index < 3; index += 1) {
      const scene = await prisma.scene.create({
        data: {
          projectId: project.id,
          orderIndex: index,
          title: `Scene ${index + 1}`,
          narration: labels[index]!,
          durationSeconds: 8,
          status: "COMPLETED",
        },
      });
      await prisma.generatedImage.create({
        data: {
          sceneId: scene.id,
          provider: "test-fixture",
          prompt: "Generated local solid-colour verification image.",
          filePath: relative(images[index]!),
          width: 1280,
          height: 720,
          status: "COMPLETED",
          isSelected: true,
        },
      });
      await prisma.voiceover.create({
        data: {
          sceneId: scene.id,
          provider: "test-fixture",
          voiceId: "tone",
          text: labels[index]!,
          filePath: relative(narration[index]!),
          mimeType: "audio/wav",
          durationSeconds: 8,
          status: "COMPLETED",
        },
      });
    }
    await prisma.audioAsset.create({
      data: {
        projectId: project.id,
        userId: user.id,
        kind: "MUSIC",
        name: "Local 3 kHz verification music",
        filePath: relative(music),
        durationSeconds: 30,
      },
    });

    const render = async (resolution: "720p" | "1080p", burnSubtitles: boolean, includeMusic: boolean) => {
      const job = await createRenderJob(user.id, project.id, {
        projectId: project.id,
        resolution,
        burnSubtitles,
        includeMusic,
      });
      const claimed = await claimNextRenderJob();
      expect(claimed?.id).toBe(job.id);
      await processRenderJob(job.id, {
        ffmpegPath: FFMPEG,
        storageDir: storageRoot(),
        logger: () => undefined,
      });
      const finished = await prisma.renderingJob.findUniqueOrThrow({ where: { id: job.id } });
      expect(finished.status).toBe("COMPLETED");
      expect(finished.outputPath).toBeTruthy();
      return {
        job: finished,
        file: path.resolve(storageRoot(), finished.outputPath!),
      };
    };

    // --- 720p with music and subtitles, 720p without either ------------------
    const withEffects = await render("720p", true, true);
    const plain = await render("720p", false, false);

    const probe720 = await ffprobeJson(withEffects.file);
    const video720 = probe720.streams.find((s) => s.codec_type === "video");
    const audio720 = probe720.streams.find((s) => s.codec_type === "audio");
    expect(video720).toMatchObject({ codec_name: "h264", width: 1280, height: 720 });
    expect(audio720).toMatchObject({ codec_name: "aac" });
    expect(Number(probe720.format.duration)).toBeGreaterThanOrEqual(23.9);
    expect(Number(probe720.format.size)).toBeGreaterThan(50_000);

    // Music is 3 kHz; narration tones are 440/554/659 Hz. Two cascaded
    // narrow band-passes isolate 3 kHz so narration leakage cannot dominate.
    const band = "bandpass=f=3000:width_type=h:w=200,bandpass=f=3000:width_type=h:w=200";
    const musicBand = await meanVolume(withEffects.file, band);
    const plainBand = await meanVolume(plain.file, band);
    expect(musicBand).toBeGreaterThan(plainBand + 6);

    // Subtitles are white text near the bottom. The same frame has a higher
    // average luma when burned in. Crop the lower 220 px of the 720p frame.
    const lumaWithSubs = await bottomLuma(withEffects.file, "1280:220:0:500");
    const lumaWithoutSubs = await bottomLuma(plain.file, "1280:220:0:500");
    expect(lumaWithSubs).toBeGreaterThan(lumaWithoutSubs + 0.5);

    // --- 1080p export with progress sampling ---------------------------------
    const job1080 = await createRenderJob(user.id, project.id, {
      projectId: project.id,
      resolution: "1080p",
      burnSubtitles: true,
      includeMusic: true,
    });
    expect((await claimNextRenderJob())?.id).toBe(job1080.id);

    const progressSamples: number[] = [];
    const running = processRenderJob(job1080.id, {
      ffmpegPath: FFMPEG,
      storageDir: storageRoot(),
      logger: () => undefined,
    });
    let terminal = false;
    running.finally(() => {
      terminal = true;
    });
    while (!terminal) {
      await sleep(150);
      const row = await prisma.renderingJob.findUnique({
        where: { id: job1080.id },
        select: { progress: true, status: true },
      });
      if (!row) break;
      progressSamples.push(row.progress);
      if (row.status !== "PROCESSING" && row.status !== "PENDING") break;
    }
    await running;

    const finished1080 = await prisma.renderingJob.findUniqueOrThrow({
      where: { id: job1080.id },
    });
    expect(finished1080.status).toBe("COMPLETED");
    expect(progressSamples.some((p) => p > 0 && p < 100)).toBe(true);
    expect(finished1080.progress).toBe(100);

    const output1080 = path.resolve(storageRoot(), finished1080.outputPath!);
    const probe1080 = await ffprobeJson(output1080);
    const video1080 = probe1080.streams.find((s) => s.codec_type === "video");
    expect(video1080).toMatchObject({ codec_name: "h264", width: 1920, height: 1080 });

    // Full decode pass: any corrupt frame or missing codec would print an error.
    const decodeStderr = await ffmpeg(["-v", "error", "-i", output1080, "-map", "0", "-f", "null", "-"]);
    expect(decodeStderr.trim()).toBe("");

    // --- Cancellation --------------------------------------------------------
    const cancelJob = await createRenderJob(user.id, project.id, {
      projectId: project.id,
      resolution: "1080p",
      burnSubtitles: true,
      includeMusic: true,
    });
    expect((await claimNextRenderJob())?.id).toBe(cancelJob.id);
    const cancelRun = processRenderJob(cancelJob.id, {
      ffmpegPath: FFMPEG,
      storageDir: storageRoot(),
      logger: () => undefined,
    });
    await sleep(2_000);
    await cancelRenderJob(user.id, cancelJob.id);
    await cancelRun;

    const cancelled = await prisma.renderingJob.findUniqueOrThrow({
      where: { id: cancelJob.id },
    });
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.outputPath).toBeNull();
    const cancelledOutput = path.resolve(
      storageRoot(),
      `renders/${project.id}/${cancelJob.id}-a1.mp4`,
    );
    expect(await exists(cancelledOutput)).toBe(false);

    // --- Retry after a failed attempt, using real FFmpeg for attempt 2 --------
    const retryCandidate = await createRenderJob(user.id, project.id, {
      projectId: project.id,
      resolution: "720p",
      burnSubtitles: true,
      includeMusic: true,
    });
    expect((await claimNextRenderJob())?.id).toBe(retryCandidate.id);
    await processRenderJob(retryCandidate.id, {
      ffmpegPath: FFMPEG,
      storageDir: storageRoot(),
      logger: () => undefined,
      probe: async () => ({
        name: "FFmpeg",
        command: FFMPEG,
        available: false,
        version: null,
        error: "Injected verification failure.",
      }),
    });
    const failed = await prisma.renderingJob.findUniqueOrThrow({
      where: { id: retryCandidate.id },
    });
    expect(failed.status).toBe("FAILED");
    expect(failed.attempts).toBe(1);
    expect(failed.errorMessage).toMatch(/FFmpeg is not available/i);

    await retryRenderJob(user.id, retryCandidate.id);
    // Simulate a leftover file from the failed attempt; attempt 2 must clear it.
    const firstAttemptFile = path.resolve(
      storageRoot(),
      `renders/${project.id}/${retryCandidate.id}-a1.mp4`,
    );
    await mkdir(path.dirname(firstAttemptFile), { recursive: true });
    await copyFile(withEffects.file, firstAttemptFile);

    const reclaimed = await claimNextRenderJob();
    expect(reclaimed?.id).toBe(retryCandidate.id);
    expect(reclaimed?.attempts).toBe(2);
    await processRenderJob(retryCandidate.id, {
      ffmpegPath: FFMPEG,
      storageDir: storageRoot(),
      logger: () => undefined,
    });

    const retried = await prisma.renderingJob.findUniqueOrThrow({
      where: { id: retryCandidate.id },
    });
    expect(retried.status).toBe("COMPLETED");
    expect(retried.attempts).toBe(2);
    expect(retried.outputPath).toBe(`renders/${project.id}/${retryCandidate.id}-a2.mp4`);
    expect(await exists(firstAttemptFile)).toBe(false);
    const secondAttemptFile = path.resolve(storageRoot(), retried.outputPath!);
    expect(await stat(secondAttemptFile)).toMatchObject({ size: expect.any(Number) });

    // --- Preserve artifacts for external FFprobe/visual inspection -----------
    await copyFile(withEffects.file, path.join(ARTIFACTS, "720p-subs-music.mp4"));
    await copyFile(plain.file, path.join(ARTIFACTS, "720p-no-subs-no-music.mp4"));
    await copyFile(output1080, path.join(ARTIFACTS, "1080p-subs-music.mp4"));
    await ffmpeg([
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      withEffects.file,
      "-ss",
      "2",
      "-frames:v",
      "1",
      path.join(ARTIFACTS, "720p-subtitle-frame.png"),
    ]);
    await ffmpeg([
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      output1080,
      "-vf",
      "fps=1/8,scale=480:-1,tile=3x1",
      "-frames:v",
      "1",
      path.join(ARTIFACTS, "1080p-contact-sheet.png"),
    ]);
  }, 300_000);
});
