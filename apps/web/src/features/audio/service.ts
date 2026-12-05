import { readFile, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import {
  getAudioLibraryTrack,
  AUDIO_LIMITS,
  DEFAULT_MOCK_VOICE_ID,
} from "@tinytots/shared";
import type { AudioAsset, Voiceover } from "@tinytots/database";
import {
  synthesizeLibraryTrack,
  type VideoProvider,
  type VoiceProvider,
} from "@tinytots/ai-core";
import { Prisma, prisma } from "@/lib/db";
import {
  decodeDataUri,
  deleteStorageFile,
  extensionForAudioMime,
  isAllowedAudioMime,
  writeStorageFile,
} from "@/lib/storage";
import { assertQuota } from "@/features/billing/service";

export class AudioServiceError extends Error {
  readonly code: "NOT_FOUND" | "LIMIT_REACHED" | "INVALID" | "PROVIDER_FAILED";

  constructor(
    code: "NOT_FOUND" | "LIMIT_REACHED" | "INVALID" | "PROVIDER_FAILED",
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "AudioServiceError";
    this.code = code;
  }
}

const sceneInclude = {
  characters: { select: { id: true, name: true, voiceId: true } },
  voiceover: true,
  project: { select: { id: true, title: true, language: true } },
} satisfies Prisma.SceneInclude;

type SceneForAudio = Prisma.SceneGetPayload<{ include: typeof sceneInclude }>;

/**
 * Estimates narration length in seconds for quota accounting.
 *
 * VOICE usage is stored in seconds (`UsageLog.units`), so the pre-generation
 * quota check must ask for the same unit or a 30-second allowance would be
 * consumed one second at a time and never be enforced. The heuristic mirrors
 * the provider-side estimate used by the mock voice engine (~2.6 words/second,
 * capped at the 60-second per-clip ceiling).
 */
export function estimateNarrationSeconds(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.min(60, Math.max(1, Math.ceil((words / 2.6) * 10) / 10));
}

async function assertProject(userId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId, deletedAt: null },
    select: { id: true, title: true, language: true },
  });
  if (!project) throw new AudioServiceError("NOT_FOUND", "Project not found.");
  return project;
}

async function loadScene(
  userId: string,
  projectId: string,
  sceneId: string,
): Promise<SceneForAudio> {
  const scene = await prisma.scene.findFirst({
    where: { id: sceneId, projectId, project: { userId, deletedAt: null } },
    include: sceneInclude,
  });
  if (!scene) throw new AudioServiceError("NOT_FOUND", "Scene not found.");
  return scene;
}

async function touchProject(projectId: string): Promise<void> {
  await prisma.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
}

async function logUsage(
  userId: string,
  projectId: string,
  input: {
    kind: "VOICE" | "VIDEO";
    status: "SUCCESS" | "FAILED";
    provider: string;
    units: number;
    errorCode?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await prisma.usageLog.create({
      data: {
        userId,
        projectId,
        kind: input.kind,
        provider: input.provider,
        status: input.status,
        units: input.units,
        costCents: 0,
        errorCode: input.errorCode ?? null,
        metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
      },
    });
  } catch (error) {
    console.error("[audio] failed to write usage log", error);
  }
}

function defaultVoiceFor(provider: VoiceProvider): string {
  return provider.descriptor.id === "mock" ? DEFAULT_MOCK_VOICE_ID : "piper-default";
}

async function readProviderAudio(result: {
  audioPath: string | null;
  audioDataUri?: string | null;
  mimeType?: string;
}): Promise<{ bytes: Buffer; mimeType: string }> {
  if (result.audioDataUri) {
    const decoded = decodeDataUri(result.audioDataUri);
    if (!decoded || !isAllowedAudioMime(decoded.mimeType)) {
      throw new AudioServiceError(
        "PROVIDER_FAILED",
        "The voice provider returned audio in an unsupported format.",
      );
    }
    if (decoded.bytes.length === 0) {
      throw new AudioServiceError("PROVIDER_FAILED", "The voice provider returned empty audio.");
    }
    return { bytes: decoded.bytes, mimeType: decoded.mimeType };
  }

  if (result.audioPath) {
    try {
      const bytes = await readFile(result.audioPath);
      return { bytes, mimeType: result.mimeType ?? "audio/wav" };
    } finally {
      // Piper writes to a temp file; the stored copy is the durable one.
      await rm(result.audioPath, { force: true }).catch(() => undefined);
    }
  }

  throw new AudioServiceError(
    "PROVIDER_FAILED",
    "The voice provider returned no audio. Configure Piper for real narration.",
  );
}

export interface GenerateVoiceoverResult {
  voiceover: Voiceover;
  isMock: boolean;
}

/**
 * Synthesises narration for one scene and stores the Wave file under
 * STORAGE_DIR. A previous version is replaced; scenes keep one current take.
 */
export async function generateSceneVoiceover(
  userId: string,
  projectId: string,
  sceneId: string,
  provider: VoiceProvider,
): Promise<GenerateVoiceoverResult> {
  const scene = await loadScene(userId, projectId, sceneId);
  const text = scene.narration?.trim();
  if (!text) {
    throw new AudioServiceError("INVALID", "Add narration to this scene before generating audio.");
  }

  // VOICE usage is measured in seconds, so reserve the estimated clip length
  // rather than a flat single unit.
  await assertQuota(userId, "VOICE", estimateNarrationSeconds(text));

  if (!provider.isAvailable()) {
    throw new AudioServiceError(
      "PROVIDER_FAILED",
      provider.descriptor.reason ?? "The selected voice provider is not available.",
    );
  }

  const castVoice = scene.characters.find((character) => character.voiceId)?.voiceId;
  const voiceId = castVoice ?? defaultVoiceFor(provider);

  let generated;
  try {
    generated = await provider.generateVoice({
      text,
      voiceId,
      language: scene.project.language,
    });
  } catch (error) {
    await logUsage(userId, projectId, {
      kind: "VOICE",
      status: "FAILED",
      provider: provider.descriptor.id,
      units: 1,
      errorCode: "PROVIDER_FAILED",
      metadata: { sceneId, voiceId, isMock: provider.descriptor.isMock },
    });
    throw new AudioServiceError(
      "PROVIDER_FAILED",
      error instanceof Error ? error.message : "Narration generation failed.",
      { cause: error },
    );
  }

  const { bytes, mimeType } = await readProviderAudio(generated);
  const extension = extensionForAudioMime(mimeType);
  if (!extension) {
    throw new AudioServiceError(
      "PROVIDER_FAILED",
      "The voice provider returned an unsupported audio format.",
    );
  }

  const relativePath = `voiceovers/${projectId}/${sceneId}-${randomUUID()}.${extension}`;
  await writeStorageFile(relativePath, bytes);

  const existing = scene.voiceover;
  const metadata = {
    isMock: generated.meta.isMock,
    simulated: generated.meta.simulated,
    model: generated.meta.model ?? null,
    note: generated.meta.note ?? null,
    bytes: bytes.length,
  };

  try {
    const voiceover = await prisma.voiceover.upsert({
      where: { sceneId: scene.id },
      create: {
        sceneId: scene.id,
        provider: generated.meta.provider,
        voiceId,
        language: scene.project.language,
        text,
        filePath: relativePath,
        mimeType,
        durationSeconds: generated.durationSeconds,
        status: "COMPLETED",
        metadataJson: JSON.stringify(metadata),
      },
      update: {
        provider: generated.meta.provider,
        voiceId,
        language: scene.project.language,
        text,
        filePath: relativePath,
        mimeType,
        durationSeconds: generated.durationSeconds,
        status: "COMPLETED",
        errorMessage: null,
        metadataJson: JSON.stringify(metadata),
      },
    });

    if (existing?.filePath && existing.filePath !== relativePath) {
      await deleteStorageFile(existing.filePath).catch(() => undefined);
    }

    await touchProject(projectId);
    await logUsage(userId, projectId, {
      kind: "VOICE",
      status: "SUCCESS",
      provider: generated.meta.provider,
      units: Math.max(1, Math.round(generated.durationSeconds)),
      metadata: {
        sceneId,
        voiceId,
        durationSeconds: generated.durationSeconds,
        isMock: generated.meta.isMock,
        simulated: generated.meta.simulated,
        model: generated.meta.model ?? null,
      },
    });

    return { voiceover, isMock: generated.meta.isMock };
  } catch (error) {
    await deleteStorageFile(relativePath).catch(() => undefined);
    throw error;
  }
}

export async function deleteSceneVoiceover(
  userId: string,
  projectId: string,
  sceneId: string,
): Promise<{ deleted: true }> {
  const scene = await loadScene(userId, projectId, sceneId);
  if (!scene.voiceover) {
    throw new AudioServiceError("NOT_FOUND", "This scene has no narration audio.");
  }

  await prisma.voiceover.delete({ where: { sceneId: scene.id } });
  if (scene.voiceover.filePath) await deleteStorageFile(scene.voiceover.filePath);
  await touchProject(projectId);

  return { deleted: true };
}

/**
 * Adds an original locally-synthesised track to the project. Tracks are real
 * Wave files, not licensed music, and the license field says so.
 */
export async function addLibraryAudioAsset(
  userId: string,
  projectId: string,
  trackId: string,
): Promise<AudioAsset> {
  await assertProject(userId, projectId);

  const track = getAudioLibraryTrack(trackId);
  if (!track) throw new AudioServiceError("INVALID", "Unknown audio track.");

  const existing = await prisma.audioAsset.findFirst({
    where: { projectId, source: `local-synth:${track.id}` },
    select: { id: true },
  });
  if (existing) {
    throw new AudioServiceError("INVALID", `${track.name} is already in this project.`);
  }

  const count = await prisma.audioAsset.count({ where: { projectId, kind: track.kind } });
  const limit =
    track.kind === "MUSIC" ? AUDIO_LIMITS.musicPerProject : AUDIO_LIMITS.sfxPerProject;
  if (count >= limit) {
    throw new AudioServiceError(
      "LIMIT_REACHED",
      `This project already has the maximum of ${limit} ${track.kind.toLowerCase()} tracks.`,
    );
  }

  const audio = synthesizeLibraryTrack(track.id);
  if (!audio) throw new AudioServiceError("INVALID", "That track could not be synthesised.");

  const relativePath = `audio/${projectId}/${randomUUID()}.wav`;
  await writeStorageFile(relativePath, audio.bytes);

  try {
    const asset = await prisma.audioAsset.create({
      data: {
        projectId,
        userId,
        kind: track.kind,
        name: track.name,
        filePath: relativePath,
        durationSeconds: audio.durationSeconds,
        source: `local-synth:${track.id}`,
        license: "Original local synthesis — free to use in this project.",
      },
    });
    await touchProject(projectId);
    return asset;
  } catch (error) {
    await deleteStorageFile(relativePath).catch(() => undefined);
    throw error;
  }
}

export async function deleteAudioAsset(
  userId: string,
  projectId: string,
  assetId: string,
): Promise<{ deleted: true }> {
  await assertProject(userId, projectId);

  const asset = await prisma.audioAsset.findFirst({ where: { id: assetId, projectId } });
  if (!asset) throw new AudioServiceError("NOT_FOUND", "Audio track not found.");

  await prisma.audioAsset.delete({ where: { id: asset.id } });
  await deleteStorageFile(asset.filePath);
  await touchProject(projectId);

  return { deleted: true };
}

export interface SceneMotionPlan {
  sceneId: string;
  prompt: string;
  status: "SIMULATED" | "COMPLETED";
  provider: string;
  isMock: boolean;
  note: string;
}

/**
 * Calls the video/animation provider interface. The current mock provider only
 * returns a plan and never fabricates a video file, so the row is stored as
 * SIMULATED and the UI says so.
 */
export async function createSceneMotionPlan(
  userId: string,
  projectId: string,
  sceneId: string,
  provider: VideoProvider,
): Promise<SceneMotionPlan> {
  const scene = await loadScene(userId, projectId, sceneId);
  const prompt =
    scene.animationInstruction?.trim() ||
    scene.description?.trim() ||
    scene.title?.trim() ||
    "A gentle animated moment.";

  await assertQuota(userId, "VIDEO");

  if (!provider.isAvailable()) {
    throw new AudioServiceError(
      "PROVIDER_FAILED",
      provider.descriptor.reason ?? "The animation provider is not available.",
    );
  }

  let generated;
  try {
    generated = await provider.generateVideo({
      prompt,
      durationSeconds: scene.durationSeconds ?? 6,
      width: 1920,
      height: 1080,
    });
  } catch (error) {
    await logUsage(userId, projectId, {
      kind: "VIDEO",
      status: "FAILED",
      provider: provider.descriptor.id,
      units: 1,
      errorCode: "PROVIDER_FAILED",
      metadata: { sceneId, isMock: provider.descriptor.isMock },
    });
    throw new AudioServiceError(
      "PROVIDER_FAILED",
      error instanceof Error ? error.message : "Motion planning failed.",
      { cause: error },
    );
  }

  const status = generated.videoPath ? "COMPLETED" : "SIMULATED";
  const note =
    generated.meta.note ??
    "No video file was produced. The animation provider interface is connected but only mock plans exist.";

  await prisma.generatedVideo.deleteMany({ where: { sceneId: scene.id, status: "SIMULATED" } });
  await prisma.generatedVideo.create({
    data: {
      sceneId: scene.id,
      provider: generated.meta.provider,
      model: generated.meta.model ?? null,
      prompt,
      filePath: generated.videoPath,
      durationSeconds: generated.durationSeconds,
      width: 1920,
      height: 1080,
      status,
      metadataJson: JSON.stringify({
        isMock: generated.meta.isMock,
        simulated: generated.meta.simulated,
        note,
        plannedAt: new Date().toISOString(),
      }),
    },
  });

  await touchProject(projectId);
  await logUsage(userId, projectId, {
    kind: "VIDEO",
    status: "SUCCESS",
    provider: generated.meta.provider,
    units: 1,
    metadata: {
      sceneId,
      isMock: generated.meta.isMock,
      simulated: generated.meta.simulated,
      producedFile: Boolean(generated.videoPath),
    },
  });

  return {
    sceneId: scene.id,
    prompt,
    status,
    provider: generated.meta.provider,
    isMock: generated.meta.isMock,
    note,
  };
}

export async function deleteSceneMotionPlan(
  userId: string,
  projectId: string,
  sceneId: string,
): Promise<{ deleted: true }> {
  const scene = await loadScene(userId, projectId, sceneId);

  const deleted = await prisma.generatedVideo.deleteMany({
    where: { sceneId: scene.id, status: "SIMULATED" },
  });
  if (deleted.count === 0) {
    throw new AudioServiceError("NOT_FOUND", "This scene has no simulated motion plan.");
  }
  await touchProject(projectId);
  return { deleted: true };
}
