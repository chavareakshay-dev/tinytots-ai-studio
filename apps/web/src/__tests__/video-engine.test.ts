import { afterEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  buildRenderPlan,
  buildSrt,
  parseProgressValue,
  percentFor,
  renderPlan,
  wrapSubtitle,
  type CommandRunner,
} from "@tinytots/video-engine";

const temporaryDirectories: string[] = [];

async function tempDir(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "tinytots-render-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }).catch(() => undefined),
    ),
  );
});

function planInput() {
  return {
    jobId: "job-1",
    projectId: "project-1",
    projectTitle: "Moonlight",
    resolution: "720p",
    aspectRatio: "9:16",
    scenes: [
      {
        id: "scene-1",
        orderIndex: 1,
        title: "The clearing",
        narration: "A small fox looks up at the quiet moon and smiles.",
        durationSeconds: 5,
        imagePath: null,
        audioPath: null,
      },
      {
        id: "scene-2",
        orderIndex: 2,
        title: "The stars",
        narration: null,
        durationSeconds: null,
        imagePath: null,
        audioPath: null,
      },
    ],
    musicPath: null,
    burnSubtitles: true,
    includeMusic: false,
  };
}

describe("render plan", () => {
  it("uses vertical dimensions and clamps missing or excessive durations", () => {
    const plan = buildRenderPlan(planInput());
    expect(plan.width).toBe(720);
    expect(plan.height).toBe(1280);
    expect(plan.scenes[0]?.durationSeconds).toBe(5);
    expect(plan.scenes[1]?.durationSeconds).toBe(4);
    expect(plan.totalDurationSeconds).toBe(9);
  });

  it("wraps long narration into at most three subtitle lines", () => {
    const text = Array.from({ length: 60 }, (_, index) => `word${index}`).join(" ");
    const wrapped = wrapSubtitle(text, 30, 3);
    const lines = wrapped.split("\n");
    expect(lines).toHaveLength(3);
    expect(wrapped.endsWith("…")).toBe(true);
    expect(lines.every((line) => line.length <= 30)).toBe(true);
  });

  it("builds SRT cues in timeline order", () => {
    const plan = buildRenderPlan(planInput());
    const srt = buildSrt(plan);
    expect(srt).toContain("00:00:00,000 --> 00:00:05,000");
    expect(srt).toContain("A small fox looks up");
    expect(srt).not.toContain("00:00:05,000 --> 00:00:09,000");
  });

  it("parses FFmpeg progress values", () => {
    expect(parseProgressValue("out_time", "00:01:02.500")).toBe(62.5);
    expect(parseProgressValue("out_time_ms", "1500000")).toBe(1.5);
    expect(percentFor(5, 10)).toBe(50);
    expect(percentFor(20, 10)).toBe(100);
  });
});

describe("renderPlan", () => {
  it("renders scenes, subtitles and a music mix through the injected runner", async () => {
    const directory = await tempDir();
    const workDir = path.join(directory, "work");
    const outputPath = path.join(directory, "out", "video.mp4");
    const imagePath = path.join(directory, "still.png");
    const audioPath = path.join(directory, "voice.wav");
    const musicPath = path.join(directory, "music.wav");
    await writeFile(imagePath, Buffer.from("image"));
    await writeFile(audioPath, Buffer.from("voice"));
    await writeFile(musicPath, Buffer.from("music"));

    const calls: string[][] = [];
    const progress: number[] = [];

    const runner: CommandRunner = async (_command, args, options) => {
      calls.push(args);
      options.onProgress?.(50);
      const target = args[args.length - 1] ?? "";
      if (target.endsWith(".mp4")) {
        const file = path.isAbsolute(target) ? target : path.resolve(options.cwd, target);
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, Buffer.from("fake-mp4"));
      }
    };

    const plan = buildRenderPlan({
      ...planInput(),
      scenes: [
        {
          id: "scene-1",
          orderIndex: 1,
          title: "The clearing",
          narration: "A small fox looks up at the quiet moon.",
          durationSeconds: 5,
          imagePath,
          audioPath,
        },
      ],
      musicPath,
      includeMusic: true,
    });

    const result = await renderPlan(plan, {
      ffmpegPath: "ffmpeg",
      workDir,
      outputPath,
      runner,
      onProgress: (value) => progress.push(value),
    });

    expect(result.bytes).toBeGreaterThan(0);
    expect(result.sceneFiles).toBe(1);
    expect(result.burnedSubtitles).toBe(true);
    expect(result.mixedMusic).toBe(true);
    expect(progress.at(-1)).toBe(100);

    const subtitles = await readFile(path.join(workDir, "subtitles.srt"), "utf8");
    expect(subtitles).toContain("A small fox looks up");

    const finalCall = calls.at(-1)?.join(" ") ?? "";
    expect(finalCall).toContain("subtitles=subtitles.srt");
    expect(finalCall).toContain("volume=0.18");
  });
});
