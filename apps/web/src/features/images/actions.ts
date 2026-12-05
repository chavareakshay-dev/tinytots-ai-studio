"use server";

import { revalidatePath } from "next/cache";
import { ProviderError } from "@tinytots/ai-core";
import type { ActionState } from "@tinytots/shared";
import {
  fieldErrorsFrom,
  generateSceneImagesSchema,
  sceneImageTargetSchema,
} from "@tinytots/validation";
import { requireUser } from "@/lib/auth/authorization";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getImageProvider } from "@/lib/system";
import { BillingServiceError } from "@/features/billing/service";
import {
  deleteSceneImage,
  generateSceneImages,
  ImageServiceError,
  selectSceneImage,
} from "./service";

export type ImageActionState = ActionState & {
  generated?: number;
  provider?: string;
  isMock?: boolean;
  selectedId?: string | null;
};

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function imageErrorState(error: unknown): ImageActionState {
  if (error instanceof ImageServiceError) {
    return { ok: false, message: error.message };
  }
  if (error instanceof BillingServiceError) {
    return { ok: false, message: error.message };
  }
  if (error instanceof ProviderError) {
    return { ok: false, message: error.message };
  }
  console.error("[images] action failed", error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

function revalidateProject(projectId: string): void {
  revalidatePath(`/dashboard/projects/${projectId}`);
  revalidatePath("/dashboard/projects");
  revalidatePath("/dashboard/images");
  revalidatePath("/dashboard");
}

export async function generateSceneImagesAction(
  _previous: ImageActionState | null,
  formData: FormData,
): Promise<ImageActionState> {
  const user = await requireUser();
  const limit = await consumeRateLimit("imageGeneration", `image:${user.id}`);
  if (!limit.allowed) {
    return {
      ok: false,
      message: "You have reached the image generation limit. Please try again later.",
    };
  }

  const parsed = generateSceneImagesSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
    prompt: field(formData, "prompt"),
    negativePrompt: field(formData, "negativePrompt"),
    seed: field(formData, "seed"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const { projectId, sceneId, ...input } = parsed.data;
    const provider = getImageProvider();
    const result = await generateSceneImages(user.id, projectId, sceneId, input, provider);
    revalidateProject(projectId);

    return {
      ok: true,
      message: `Generated ${result.images.length} image${
        result.images.length === 1 ? "" : "s"
      }${result.meta.isMock ? " (labelled mock previews)" : ""}.`,
      generated: result.images.length,
      provider: result.meta.provider,
      isMock: result.meta.isMock,
      selectedId: result.selectedId,
    };
  } catch (error) {
    return imageErrorState(error);
  }
}

export async function selectSceneImageAction(
  _previous: ImageActionState | null,
  formData: FormData,
): Promise<ImageActionState> {
  const user = await requireUser();

  const parsed = sceneImageTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
    imageId: field(formData, "imageId"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const result = await selectSceneImage(
      user.id,
      parsed.data.projectId,
      parsed.data.sceneId,
      parsed.data.imageId,
    );
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: "Selected image updated.", selectedId: result.selectedId };
  } catch (error) {
    return imageErrorState(error);
  }
}

export async function deleteSceneImageAction(
  _previous: ImageActionState | null,
  formData: FormData,
): Promise<ImageActionState> {
  const user = await requireUser();

  const parsed = sceneImageTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
    imageId: field(formData, "imageId"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const result = await deleteSceneImage(
      user.id,
      parsed.data.projectId,
      parsed.data.sceneId,
      parsed.data.imageId,
    );
    revalidateProject(parsed.data.projectId);
    return {
      ok: true,
      message: "Image version deleted.",
      selectedId: result.selectedId,
    };
  } catch (error) {
    return imageErrorState(error);
  }
}
