import { Prisma, prisma } from "@/lib/db";
import { countWords } from "@tinytots/shared";
import type { GenerationMeta, ScriptProvider } from "@tinytots/ai-core";
import type { Scene } from "@tinytots/database";
import type { GenerateScriptInput, UpdateSceneInput } from "@tinytots/validation";
import { assertQuota } from "@/features/billing/service";

export class ScriptServiceError extends Error {
  readonly code: "NOT_FOUND" | "PROVIDER_FAILED" | "INVALID";

  constructor(code: "NOT_FOUND" | "PROVIDER_FAILED" | "INVALID", message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ScriptServiceError";
    this.code = code;
  }
}

export type ScriptSummary = {
  id: string;
  content: string;
  source: string;
  provider: string | null;
  wordCount: number;
  updatedAt: Date;
};

export type GenerateScriptResult = {
  scriptId: string;
  sceneCount: number;
  title: string;
  logline: string;
  meta: GenerationMeta;
};

async function assertProject(userId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId, deletedAt: null },
    select: { id: true, title: true, language: true, targetAge: true, status: true },
  });

  if (!project) throw new ScriptServiceError("NOT_FOUND", "Project not found.");
  return project;
}

async function touchProject(projectId: string, promoteDraft = false): Promise<void> {
  await prisma.project.update({
    where: { id: projectId },
    data: {
      updatedAt: new Date(),
      ...(promoteDraft ? { status: "IN_PROGRESS" } : {}),
    },
  });
}

/** Converts generated scenes into an editable plain-text script. */
export function renderScriptText(input: {
  title: string;
  logline: string;
  scenes: Array<{
    title: string;
    description: string;
    narration: string;
    visualPrompt: string;
    cameraDirection: string;
    animationInstruction: string;
    durationSeconds: number;
  }>;
}): string {
  const header = [input.title, input.logline].filter(Boolean).join("\n\n");

  const scenes = input.scenes.map((scene, index) => {
    const lines = [`Scene ${index + 1} — ${scene.title}`];
    if (scene.description) lines.push(scene.description);
    if (scene.narration) lines.push(`Narration: ${scene.narration}`);
    if (scene.visualPrompt) lines.push(`Visual: ${scene.visualPrompt}`);
    if (scene.cameraDirection) lines.push(`Camera: ${scene.cameraDirection}`);
    if (scene.animationInstruction) lines.push(`Animation: ${scene.animationInstruction}`);
    lines.push(`Duration: ${scene.durationSeconds}s`);
    return lines.join("\n");
  });

  return [header, ...scenes].filter(Boolean).join("\n\n");
}

/** Loads the script for a project the user owns, or null when absent. */
export async function getScript(userId: string, projectId: string): Promise<ScriptSummary | null> {
  await assertProject(userId, projectId);

  return prisma.script.findUnique({
    where: { projectId },
    select: {
      id: true,
      content: true,
      source: true,
      provider: true,
      wordCount: true,
      updatedAt: true,
    },
  });
}

/**
 * Upserts manually edited script content. Saving an empty script removes the
 * row so the pipeline honestly shows "no script" again.
 */
export async function saveScript(
  userId: string,
  projectId: string,
  content: string,
): Promise<{ wordCount: number; updatedAt: Date; removed: boolean }> {
  const project = await assertProject(userId, projectId);
  const wordCount = countWords(content);

  if (!content.trim()) {
    await prisma.script.deleteMany({ where: { projectId } });
    await touchProject(projectId);
    return { wordCount: 0, updatedAt: new Date(), removed: true };
  }

  const script = await prisma.script.upsert({
    where: { projectId },
    create: {
      projectId,
      content,
      source: "MANUAL",
      language: project.language,
      wordCount,
    },
    // Editing keeps provenance: an AI-generated script is still labelled as AI.
    update: { content, wordCount, language: project.language },
    select: { wordCount: true, updatedAt: true },
  });

  await touchProject(projectId, project.status === "DRAFT");
  return { ...script, removed: false };
}

async function logUsage(
  userId: string,
  projectId: string,
  input: {
    status: "SUCCESS" | "FAILED";
    provider: string;
    errorCode?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await prisma.usageLog.create({
      data: {
        userId,
        projectId,
        kind: "SCRIPT",
        provider: input.provider,
        status: input.status,
        units: 1,
        costCents: 0,
        errorCode: input.errorCode ?? null,
        metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
      },
    });
  } catch (error) {
    // Usage logging must never hide the real generation outcome.
    console.error("[script] failed to write usage log", error);
  }
}

/**
 * Generates a script and storyboard through the supplied provider, then
 * replaces the project's script and scenes in one transaction. Regeneration is
 * destructive by design and the UI warns before it runs.
 */
export async function generateScript(
  userId: string,
  projectId: string,
  input: GenerateScriptInput,
  provider: ScriptProvider,
): Promise<GenerateScriptResult> {
  const project = await assertProject(userId, projectId);

  await assertQuota(userId, "SCRIPT");

  let generated;
  try {
    generated = await provider.generateScript({
      prompt: input.prompt,
      language: project.language,
      targetAge: project.targetAge ?? "5-7",
      durationSeconds: input.durationSeconds,
      tone: input.tone,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The script provider did not return a result.";
    await logUsage(userId, projectId, {
      status: "FAILED",
      provider: provider.descriptor.id,
      errorCode: "PROVIDER_ERROR",
      metadata: { message: message.slice(0, 500) },
    });
    throw new ScriptServiceError("PROVIDER_FAILED", message, { cause: error });
  }

  const content = renderScriptText(generated);

  const result = await prisma.$transaction(async (tx) => {
    const script = await tx.script.upsert({
      where: { projectId },
      create: {
        projectId,
        content,
        source: "AI",
        provider: generated.meta.provider,
        language: project.language,
        wordCount: countWords(content),
      },
      update: {
        content,
        source: "AI",
        provider: generated.meta.provider,
        language: project.language,
        wordCount: countWords(content),
      },
      select: { id: true },
    });

    await tx.scene.deleteMany({ where: { projectId } });

    for (const [index, scene] of generated.scenes.entries()) {
      await tx.scene.create({
        data: {
          projectId,
          orderIndex: index + 1,
          title: scene.title,
          description: scene.description,
          narration: scene.narration,
          visualPrompt: scene.visualPrompt,
          cameraDirection: scene.cameraDirection,
          animationInstruction: scene.animationInstruction,
          durationSeconds: scene.durationSeconds,
          status: "PENDING",
        },
      });
    }

    await tx.project.update({
      where: { id: projectId },
      data: {
        updatedAt: new Date(),
        ...(project.status === "DRAFT" ? { status: "IN_PROGRESS" } : {}),
      },
    });

    await tx.usageLog.create({
      data: {
        userId,
        projectId,
        kind: "SCRIPT",
        provider: generated.meta.provider,
        status: "SUCCESS",
        units: 1,
        costCents: 0,
        metadataJson: JSON.stringify({
          model: generated.meta.model ?? null,
          isMock: generated.meta.isMock,
          simulated: generated.meta.simulated,
          sceneCount: generated.scenes.length,
          durationMs: generated.meta.durationMs,
        }),
      },
    });

    return { scriptId: script.id, sceneCount: generated.scenes.length };
  });

  return {
    ...result,
    title: generated.title,
    logline: generated.logline,
    meta: generated.meta,
  };
}

async function assertScene(userId: string, projectId: string, sceneId: string): Promise<Scene> {
  const scene = await prisma.scene.findFirst({
    where: {
      id: sceneId,
      projectId,
      project: { userId, deletedAt: null },
    },
  });

  if (!scene) throw new ScriptServiceError("NOT_FOUND", "Scene not found.");
  return scene;
}

function nullableText(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export async function updateScene(
  userId: string,
  projectId: string,
  sceneId: string,
  input: Omit<UpdateSceneInput, "projectId" | "sceneId">,
): Promise<Scene> {
  await assertScene(userId, projectId, sceneId);

  const title = nullableText(input.title);
  const description = nullableText(input.description);
  const narration = nullableText(input.narration);
  const visualPrompt = nullableText(input.visualPrompt);
  const cameraDirection = nullableText(input.cameraDirection);
  const animationInstruction = nullableText(input.animationInstruction);

  const data: Prisma.SceneUpdateInput = {
    ...(title !== undefined ? { title } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(narration !== undefined ? { narration } : {}),
    ...(visualPrompt !== undefined ? { visualPrompt } : {}),
    ...(cameraDirection !== undefined ? { cameraDirection } : {}),
    ...(animationInstruction !== undefined ? { animationInstruction } : {}),
    ...(input.durationSeconds !== undefined ? { durationSeconds: input.durationSeconds } : {}),
  };

  const scene = await prisma.scene.update({ where: { id: sceneId }, data });
  await touchProject(projectId);
  return scene;
}

export async function addScene(userId: string, projectId: string): Promise<Scene> {
  await assertProject(userId, projectId);

  const last = await prisma.scene.aggregate({
    where: { projectId },
    _max: { orderIndex: true },
  });

  const scene = await prisma.scene.create({
    data: {
      projectId,
      orderIndex: (last._max.orderIndex ?? 0) + 1,
      title: "New scene",
      status: "PENDING",
    },
  });

  await touchProject(projectId);
  return scene;
}

export async function deleteScene(
  userId: string,
  projectId: string,
  sceneId: string,
): Promise<{ deleted: true }> {
  await assertScene(userId, projectId, sceneId);

  await prisma.$transaction(async (tx) => {
    await tx.scene.delete({ where: { id: sceneId } });

    const remaining = await tx.scene.findMany({
      where: { projectId },
      orderBy: { orderIndex: "asc" },
      select: { id: true },
    });

    for (const [index, scene] of remaining.entries()) {
      await tx.scene.update({
        where: { id: scene.id },
        data: { orderIndex: index + 1 },
      });
    }

    await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
  });

  return { deleted: true };
}

export async function moveScene(
  userId: string,
  projectId: string,
  sceneId: string,
  direction: "up" | "down",
): Promise<{ moved: boolean }> {
  const scene = await assertScene(userId, projectId, sceneId);

  const scenes = await prisma.scene.findMany({
    where: { projectId },
    orderBy: { orderIndex: "asc" },
    select: { id: true, orderIndex: true },
  });

  const index = scenes.findIndex((item) => item.id === scene.id);
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  const target = scenes[targetIndex];
  if (index < 0 || !target) return { moved: false };

  await prisma.$transaction(async (tx) => {
    // Move through a temporary index to avoid the unique(orderIndex) constraint.
    await tx.scene.update({ where: { id: scene.id }, data: { orderIndex: -1 } });
    await tx.scene.update({
      where: { id: target.id },
      data: { orderIndex: scene.orderIndex },
    });
    await tx.scene.update({
      where: { id: scene.id },
      data: { orderIndex: target.orderIndex },
    });
    await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
  });

  return { moved: true };
}
