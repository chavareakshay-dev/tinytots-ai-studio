"use server";

import { revalidatePath } from "next/cache";
import { ProviderError } from "@tinytots/ai-core";
import type { ActionState } from "@tinytots/shared";
import {
  fieldErrorsFrom,
  generateScriptSchema,
  moveSceneSchema,
  saveScriptSchema,
  sceneTargetSchema,
  updateSceneSchema,
} from "@tinytots/validation";
import { requireUser } from "@/lib/auth/authorization";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getScriptProvider } from "@/lib/system";
import { BillingServiceError } from "@/features/billing/service";
import {
  addScene,
  deleteScene,
  generateScript,
  moveScene,
  saveScript,
  ScriptServiceError,
  updateScene,
} from "./service";

export type ScriptMeta = {
  provider: string;
  model?: string;
  isMock: boolean;
  note?: string;
  sceneCount: number;
};

export type ScriptActionState = ActionState & {
  savedAt?: string;
  meta?: ScriptMeta;
};

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function scriptErrorState(error: unknown): ScriptActionState {
  if (error instanceof ScriptServiceError) {
    return { ok: false, message: error.message };
  }
  if (error instanceof BillingServiceError) {
    return { ok: false, message: error.message };
  }
  if (error instanceof ProviderError) {
    return { ok: false, message: error.message };
  }
  console.error("[script] action failed", error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

function revalidateProject(projectId: string): void {
  revalidatePath(`/dashboard/projects/${projectId}`);
  revalidatePath("/dashboard/projects");
  revalidatePath("/dashboard");
}

export async function saveScriptAction(
  _previous: ScriptActionState | null,
  formData: FormData,
): Promise<ScriptActionState> {
  const user = await requireUser();

  const parsed = saveScriptSchema.safeParse({
    projectId: field(formData, "projectId"),
    content: field(formData, "content"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const result = await saveScript(user.id, parsed.data.projectId, parsed.data.content);
    return {
      ok: true,
      message: result.removed ? "Script cleared." : "Script saved.",
      savedAt: result.updatedAt.toISOString(),
    };
  } catch (error) {
    return scriptErrorState(error);
  }
}

export async function generateScriptAction(
  _previous: ScriptActionState | null,
  formData: FormData,
): Promise<ScriptActionState> {
  const user = await requireUser();
  const limit = await consumeRateLimit("aiGeneration", `script:${user.id}`);
  if (!limit.allowed) {
    return {
      ok: false,
      message: "You have reached the script generation limit. Please try again later.",
    };
  }

  const parsed = generateScriptSchema.safeParse({
    projectId: field(formData, "projectId"),
    prompt: field(formData, "prompt"),
    tone: field(formData, "tone"),
    durationSeconds: field(formData, "durationSeconds") || "48",
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const provider = getScriptProvider();
    const result = await generateScript(user.id, parsed.data.projectId, parsed.data, provider);
    revalidateProject(parsed.data.projectId);

    return {
      ok: true,
      message: `Generated ${result.sceneCount} scene${result.sceneCount === 1 ? "" : "s"}.`,
      meta: {
        provider: result.meta.provider,
        model: result.meta.model,
        isMock: result.meta.isMock,
        note: result.meta.note,
        sceneCount: result.sceneCount,
      },
    };
  } catch (error) {
    return scriptErrorState(error);
  }
}

export async function updateSceneAction(
  _previous: ScriptActionState | null,
  formData: FormData,
): Promise<ScriptActionState> {
  const user = await requireUser();

  const parsed = updateSceneSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
    title: field(formData, "title"),
    description: field(formData, "description"),
    narration: field(formData, "narration"),
    visualPrompt: field(formData, "visualPrompt"),
    cameraDirection: field(formData, "cameraDirection"),
    animationInstruction: field(formData, "animationInstruction"),
    durationSeconds: field(formData, "durationSeconds"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const { projectId, sceneId, ...input } = parsed.data;
    const scene = await updateScene(user.id, projectId, sceneId, input);
    revalidateProject(projectId);
    return {
      ok: true,
      message: "Scene saved.",
      savedAt: scene.updatedAt.toISOString(),
    };
  } catch (error) {
    return scriptErrorState(error);
  }
}

export async function addSceneAction(
  _previous: ScriptActionState | null,
  formData: FormData,
): Promise<ScriptActionState> {
  const user = await requireUser();

  const parsed = sceneTargetSchema.pick({ projectId: true }).safeParse({
    projectId: field(formData, "projectId"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const scene = await addScene(user.id, parsed.data.projectId);
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: `Scene ${scene.orderIndex} added.` };
  } catch (error) {
    return scriptErrorState(error);
  }
}

export async function deleteSceneAction(
  _previous: ScriptActionState | null,
  formData: FormData,
): Promise<ScriptActionState> {
  const user = await requireUser();

  const parsed = sceneTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    await deleteScene(user.id, parsed.data.projectId, parsed.data.sceneId);
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: "Scene deleted and numbering updated." };
  } catch (error) {
    return scriptErrorState(error);
  }
}

export async function moveSceneAction(
  _previous: ScriptActionState | null,
  formData: FormData,
): Promise<ScriptActionState> {
  const user = await requireUser();

  const parsed = moveSceneSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
    direction: field(formData, "direction"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const result = await moveScene(
      user.id,
      parsed.data.projectId,
      parsed.data.sceneId,
      parsed.data.direction,
    );
    if (!result.moved) return { ok: true, message: "Scene is already at the edge." };

    revalidateProject(parsed.data.projectId);
    return { ok: true, message: "Scene order updated." };
  } catch (error) {
    return scriptErrorState(error);
  }
}
