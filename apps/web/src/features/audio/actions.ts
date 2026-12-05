"use server";

import { revalidatePath } from "next/cache";
import { ProviderError } from "@tinytots/ai-core";
import type { ActionState } from "@tinytots/shared";
import {
  addAudioAssetSchema,
  audioAssetTargetSchema,
  fieldErrorsFrom,
  sceneAudioTargetSchema,
} from "@tinytots/validation";
import { requireUser } from "@/lib/auth/authorization";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getVideoProvider, getVoiceProvider } from "@/lib/system";
import { BillingServiceError } from "@/features/billing/service";
import {
  addLibraryAudioAsset,
  AudioServiceError,
  createSceneMotionPlan,
  deleteAudioAsset,
  deleteSceneMotionPlan,
  deleteSceneVoiceover,
  generateSceneVoiceover,
} from "./service";

export type AudioActionState = ActionState & { isMock?: boolean };

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function audioErrorState(error: unknown): AudioActionState {
  if (error instanceof AudioServiceError) return { ok: false, message: error.message };
  if (error instanceof BillingServiceError) return { ok: false, message: error.message };
  if (error instanceof ProviderError) return { ok: false, message: error.message };
  console.error("[audio] action failed", error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

function revalidateProject(projectId: string): void {
  revalidatePath(`/dashboard/projects/${projectId}`);
  revalidatePath("/dashboard/projects");
  revalidatePath("/dashboard/voice");
  revalidatePath("/dashboard/editor");
  revalidatePath("/dashboard");
}

export async function generateVoiceoverAction(
  _previous: AudioActionState | null,
  formData: FormData,
): Promise<AudioActionState> {
  const user = await requireUser();
  const limit = await consumeRateLimit("voiceGeneration", `voice:${user.id}`);
  if (!limit.allowed) {
    return { ok: false, message: "You have reached the narration limit. Please try again later." };
  }

  const parsed = sceneAudioTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    const provider = getVoiceProvider();
    const result = await generateSceneVoiceover(
      user.id,
      parsed.data.projectId,
      parsed.data.sceneId,
      provider,
    );
    revalidateProject(parsed.data.projectId);
    return {
      ok: true,
      isMock: result.isMock,
      message: result.isMock
        ? "Generated a labelled mock narration tone. It is not speech."
        : "Narration generated with the local voice provider.",
    };
  } catch (error) {
    return audioErrorState(error);
  }
}

export async function deleteVoiceoverAction(
  _previous: AudioActionState | null,
  formData: FormData,
): Promise<AudioActionState> {
  const user = await requireUser();
  const parsed = sceneAudioTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    await deleteSceneVoiceover(user.id, parsed.data.projectId, parsed.data.sceneId);
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: "Narration audio removed." };
  } catch (error) {
    return audioErrorState(error);
  }
}

export async function addAudioAssetAction(
  _previous: AudioActionState | null,
  formData: FormData,
): Promise<AudioActionState> {
  const user = await requireUser();
  const limit = await consumeRateLimit("audioLibrary", `audio:${user.id}`);
  if (!limit.allowed) {
    return { ok: false, message: "You have reached the sound library limit. Please try again later." };
  }

  const parsed = addAudioAssetSchema.safeParse({
    projectId: field(formData, "projectId"),
    trackId: field(formData, "trackId"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    const asset = await addLibraryAudioAsset(user.id, parsed.data.projectId, parsed.data.trackId);
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: `${asset.name} added to the project.` };
  } catch (error) {
    return audioErrorState(error);
  }
}

export async function deleteAudioAssetAction(
  _previous: AudioActionState | null,
  formData: FormData,
): Promise<AudioActionState> {
  const user = await requireUser();
  const parsed = audioAssetTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    assetId: field(formData, "assetId"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    await deleteAudioAsset(user.id, parsed.data.projectId, parsed.data.assetId);
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: "Audio track removed." };
  } catch (error) {
    return audioErrorState(error);
  }
}

export async function createMotionPlanAction(
  _previous: AudioActionState | null,
  formData: FormData,
): Promise<AudioActionState> {
  const user = await requireUser();
  const parsed = sceneAudioTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    const result = await createSceneMotionPlan(
      user.id,
      parsed.data.projectId,
      parsed.data.sceneId,
      getVideoProvider(),
    );
    revalidateProject(parsed.data.projectId);
    return {
      ok: true,
      isMock: result.isMock,
      message: result.isMock
        ? "Mock motion plan saved. No video file was produced."
        : "Motion plan saved.",
    };
  } catch (error) {
    return audioErrorState(error);
  }
}

export async function deleteMotionPlanAction(
  _previous: AudioActionState | null,
  formData: FormData,
): Promise<AudioActionState> {
  const user = await requireUser();
  const parsed = sceneAudioTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
  });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    await deleteSceneMotionPlan(user.id, parsed.data.projectId, parsed.data.sceneId);
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: "Motion plan removed." };
  } catch (error) {
    return audioErrorState(error);
  }
}
