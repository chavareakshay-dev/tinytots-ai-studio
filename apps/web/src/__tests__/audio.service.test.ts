import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rm } from "node:fs/promises";
import path from "node:path";
import { MockVideoProvider, MockVoiceProvider } from "@tinytots/ai-core";
import { prisma } from "@/lib/db";
import { readStorageFile, storageRoot } from "@/lib/storage";
import {
  addLibraryAudioAsset,
  AudioServiceError,
  createSceneMotionPlan,
  deleteAudioAsset,
  deleteSceneMotionPlan,
  deleteSceneVoiceover,
  estimateNarrationSeconds,
  generateSceneVoiceover,
} from "@/features/audio/service";
import { BillingServiceError } from "@/features/billing/service";
import { createTestProject, createTestUser, resetDatabase } from "./helpers";

async function setup(options: { narration?: string | null } = {}) {
  const user = await createTestUser();
  const project = await createTestProject(user.id, "Audio Test");
  const scene = await prisma.scene.create({
    data: {
      projectId: project.id,
      orderIndex: 1,
      title: "Moonlit clearing",
      description: "A small fox looks up at the moon.",
      narration:
        options.narration === undefined
          ? "Once upon a time, a small fox looked up at the quiet moon."
          : options.narration,
      durationSeconds: 8,
      animationInstruction: "Slow push in as the stars twinkle.",
    },
  });
  return { user, project, scene };
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(async () => {
  await rm(path.resolve(storageRoot()), { recursive: true, force: true }).catch(() => undefined);
});

describe("audio service · narration", () => {
  it("stores a labelled mock take, its mime type and a usage log", async () => {
    const { user, project, scene } = await setup();

    const result = await generateSceneVoiceover(
      user.id,
      project.id,
      scene.id,
      new MockVoiceProvider(),
    );

    expect(result.isMock).toBe(true);
    expect(result.voiceover.provider).toBe("mock");
    expect(result.voiceover.voiceId).toBe("mock-narrator");
    expect(result.voiceover.mimeType).toBe("audio/wav");
    expect(result.voiceover.status).toBe("COMPLETED");
    expect(result.voiceover.durationSeconds).toBeGreaterThan(0);
    expect(result.voiceover.filePath).toMatch(/^voiceovers\//);

    const bytes = await readStorageFile(result.voiceover.filePath!);
    expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");

    const metadata = JSON.parse(result.voiceover.metadataJson ?? "{}") as {
      isMock?: boolean;
      note?: string;
    };
    expect(metadata.isMock).toBe(true);
    expect(metadata.note).toMatch(/not speech/i);

    const logs = await prisma.usageLog.findMany({ where: { projectId: project.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ kind: "VOICE", provider: "mock", status: "SUCCESS" });
  });

  it("uses the voice assigned to a cast member", async () => {
    const { user, project, scene } = await setup();
    const character = await prisma.character.create({
      data: {
        projectId: project.id,
        name: "Milo",
        description: "A curious fox.",
        voiceId: "mock-calm",
      },
    });
    await prisma.scene.update({
      where: { id: scene.id },
      data: { characters: { connect: { id: character.id } } },
    });

    const result = await generateSceneVoiceover(
      user.id,
      project.id,
      scene.id,
      new MockVoiceProvider(),
    );
    expect(result.voiceover.voiceId).toBe("mock-calm");
  });

  it("replaces the previous take and deletes its file", async () => {
    const { user, project, scene } = await setup();
    const provider = new MockVoiceProvider();

    const first = await generateSceneVoiceover(user.id, project.id, scene.id, provider);
    const firstPath = first.voiceover.filePath!;
    const second = await generateSceneVoiceover(user.id, project.id, scene.id, provider);

    expect(second.voiceover.filePath).not.toBe(firstPath);
    expect(await prisma.voiceover.count({ where: { sceneId: scene.id } })).toBe(1);
    await expect(readStorageFile(firstPath)).rejects.toThrow();

    await deleteSceneVoiceover(user.id, project.id, scene.id);
    expect(await prisma.voiceover.count({ where: { sceneId: scene.id } })).toBe(0);
    await expect(readStorageFile(second.voiceover.filePath!)).rejects.toThrow();
  });

  it("refuses scenes without narration and foreign projects", async () => {
    const empty = await setup({ narration: "   " });
    await expect(
      generateSceneVoiceover(empty.user.id, empty.project.id, empty.scene.id, new MockVoiceProvider()),
    ).rejects.toMatchObject({ code: "INVALID" });

    const other = await setup();
    const stranger = await createTestUser();
    await expect(
      generateSceneVoiceover(stranger.id, other.project.id, other.scene.id, new MockVoiceProvider()),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("estimates narration length in seconds, not unit counts", () => {
    // ~2.6 words per second, clamped to the 1-60 second range.
    expect(estimateNarrationSeconds("")).toBe(1);
    expect(estimateNarrationSeconds("fox")).toBe(1);
    expect(estimateNarrationSeconds(Array(26).fill("word").join(" "))).toBeCloseTo(10, 5);
    // Never exceeds the per-clip ceiling.
    expect(estimateNarrationSeconds(Array(500).fill("word").join(" "))).toBe(60);
  });

  it("logs VOICE usage in seconds so the quota window stays accurate", async () => {
    const { user, project, scene } = await setup();

    const result = await generateSceneVoiceover(
      user.id,
      project.id,
      scene.id,
      new MockVoiceProvider(),
    );

    const [log] = await prisma.usageLog.findMany({ where: { projectId: project.id } });
    // The logged unit is the clip length in seconds, matching the quota unit.
    expect(log?.units).toBe(Math.max(1, Math.round(result.voiceover.durationSeconds ?? 0)));
    expect(log?.units).toBeGreaterThanOrEqual(1);
  });

  it("blocks narration once the FREE seconds allowance is spent", async () => {
    const { user, project, scene } = await setup();

    // FREE includes 30 seconds of narration per month; consume all of it.
    await prisma.usageLog.create({
      data: { userId: user.id, kind: "VOICE", provider: "mock", status: "SUCCESS", units: 30 },
    });

    const error = await generateSceneVoiceover(
      user.id,
      project.id,
      scene.id,
      new MockVoiceProvider(),
    ).catch((e) => e);

    expect(error).toBeInstanceOf(BillingServiceError);
    expect(error.code).toBe("UPGRADE_REQUIRED");
    expect(error.message).toContain("seconds of narration");

    // Nothing was generated or logged for the blocked attempt.
    expect(await prisma.voiceover.count()).toBe(0);
    expect(await prisma.usageLog.count()).toBe(1);
  });

  it("reserves the whole estimated clip, so a long scene cannot slip under the limit", async () => {
    const longText = Array(200).fill("word").join(" ");
    const { user, project, scene } = await setup({ narration: longText });

    // 25 of 30 seconds used: a ~60 second clip must not be allowed.
    await prisma.usageLog.create({
      data: { userId: user.id, kind: "VOICE", provider: "mock", status: "SUCCESS", units: 25 },
    });

    await expect(
      generateSceneVoiceover(user.id, project.id, scene.id, new MockVoiceProvider()),
    ).rejects.toBeInstanceOf(BillingServiceError);
  });
});

describe("audio service · sound library", () => {
  it("adds an original track once and removes it with its file", async () => {
    const { user, project } = await setup();

    const asset = await addLibraryAudioAsset(user.id, project.id, "music-starlight");
    expect(asset).toMatchObject({
      kind: "MUSIC",
      name: "Starlight Lullaby",
      source: "local-synth:music-starlight",
    });
    expect(asset.license).toMatch(/original/i);

    const bytes = await readStorageFile(asset.filePath);
    expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");

    await expect(addLibraryAudioAsset(user.id, project.id, "music-starlight")).rejects.toBeInstanceOf(
      AudioServiceError,
    );

    await deleteAudioAsset(user.id, project.id, asset.id);
    expect(await prisma.audioAsset.count({ where: { projectId: project.id } })).toBe(0);
    await expect(readStorageFile(asset.filePath)).rejects.toThrow();
  });

  it("rejects unknown tracks", async () => {
    const { user, project } = await setup();
    await expect(addLibraryAudioAsset(user.id, project.id, "not-a-track")).rejects.toMatchObject({
      code: "INVALID",
    });
  });
});

describe("audio service · motion plans", () => {
  it("stores a SIMULATED plan with no video file and logs usage", async () => {
    const { user, project, scene } = await setup();

    const plan = await createSceneMotionPlan(
      user.id,
      project.id,
      scene.id,
      new MockVideoProvider(),
    );

    expect(plan.status).toBe("SIMULATED");
    expect(plan.isMock).toBe(true);

    const stored = await prisma.generatedVideo.findMany({ where: { sceneId: scene.id } });
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ status: "SIMULATED", filePath: null, provider: "mock" });
    expect(stored[0]?.prompt).toBe("Slow push in as the stars twinkle.");

    const logs = await prisma.usageLog.findMany({ where: { projectId: project.id } });
    expect(logs[0]).toMatchObject({ kind: "VIDEO", status: "SUCCESS", costCents: 0 });

    await deleteSceneMotionPlan(user.id, project.id, scene.id);
    expect(await prisma.generatedVideo.count({ where: { sceneId: scene.id } })).toBe(0);
  });
});
