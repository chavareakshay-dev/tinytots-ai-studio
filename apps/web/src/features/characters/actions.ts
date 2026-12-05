"use server";

import { revalidatePath } from "next/cache";
import { LIMITS, type ActionState } from "@tinytots/shared";
import {
  characterAssetTargetSchema,
  characterTargetSchema,
  createCharacterSchema,
  fieldErrorsFrom,
  setSceneCharactersSchema,
  updateCharacterSchema,
} from "@tinytots/validation";
import { requireUser } from "@/lib/auth/authorization";
import {
  addCharacterAsset,
  CharacterServiceError,
  createCharacter,
  deleteCharacter,
  deleteCharacterAsset,
  setSceneCharacters,
  updateCharacter,
} from "./service";

export type CharacterActionState = ActionState & {
  assetId?: string;
};

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function characterErrorState(error: unknown): CharacterActionState {
  if (error instanceof CharacterServiceError) {
    return { ok: false, message: error.message };
  }
  console.error("[characters] action failed", error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

function revalidateProject(projectId: string): void {
  revalidatePath(`/dashboard/projects/${projectId}`);
  revalidatePath("/dashboard/projects");
  revalidatePath("/dashboard/characters");
  revalidatePath("/dashboard/images");
  revalidatePath("/dashboard");
}

export async function createCharacterAction(
  _previous: CharacterActionState | null,
  formData: FormData,
): Promise<CharacterActionState> {
  const user = await requireUser();

  const parsed = createCharacterSchema.safeParse({
    projectId: field(formData, "projectId"),
    name: field(formData, "name"),
    description: field(formData, "description"),
    appearance: field(formData, "appearance"),
    voiceId: field(formData, "voiceId"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const { projectId, ...input } = parsed.data;
    const character = await createCharacter(user.id, projectId, input);
    revalidateProject(projectId);
    return { ok: true, message: `${character.name} added to the cast.` };
  } catch (error) {
    return characterErrorState(error);
  }
}

export async function updateCharacterAction(
  _previous: CharacterActionState | null,
  formData: FormData,
): Promise<CharacterActionState> {
  const user = await requireUser();

  const parsed = updateCharacterSchema.safeParse({
    projectId: field(formData, "projectId"),
    characterId: field(formData, "characterId"),
    name: field(formData, "name"),
    description: field(formData, "description"),
    appearance: field(formData, "appearance"),
    voiceId: field(formData, "voiceId"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const { projectId, characterId, ...input } = parsed.data;
    await updateCharacter(user.id, projectId, characterId, input);
    revalidateProject(projectId);
    return { ok: true, message: "Character updated." };
  } catch (error) {
    return characterErrorState(error);
  }
}

export async function deleteCharacterAction(
  _previous: CharacterActionState | null,
  formData: FormData,
): Promise<CharacterActionState> {
  const user = await requireUser();

  const parsed = characterTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    characterId: field(formData, "characterId"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    await deleteCharacter(user.id, parsed.data.projectId, parsed.data.characterId);
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: "Character removed from the cast." };
  } catch (error) {
    return characterErrorState(error);
  }
}

export async function uploadCharacterAssetAction(
  _previous: CharacterActionState | null,
  formData: FormData,
): Promise<CharacterActionState> {
  const user = await requireUser();

  const parsed = characterTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    characterId: field(formData, "characterId"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Choose an image to upload." };
  }

  if (file.size > LIMITS.uploadMaxBytes) {
    return {
      ok: false,
      message: `Reference images must be smaller than ${Math.round(
        LIMITS.uploadMaxBytes / (1024 * 1024),
      )} MB.`,
    };
  }

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const asset = await addCharacterAsset(user.id, parsed.data.projectId, parsed.data.characterId, {
      bytes,
      mimeType: file.type,
      originalName: file.name,
    });
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: "Reference image uploaded.", assetId: asset.id };
  } catch (error) {
    return characterErrorState(error);
  }
}

export async function deleteCharacterAssetAction(
  _previous: CharacterActionState | null,
  formData: FormData,
): Promise<CharacterActionState> {
  const user = await requireUser();

  const parsed = characterAssetTargetSchema.safeParse({
    projectId: field(formData, "projectId"),
    characterId: field(formData, "characterId"),
    assetId: field(formData, "assetId"),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    await deleteCharacterAsset(
      user.id,
      parsed.data.projectId,
      parsed.data.characterId,
      parsed.data.assetId,
    );
    revalidateProject(parsed.data.projectId);
    return { ok: true, message: "Reference image removed." };
  } catch (error) {
    return characterErrorState(error);
  }
}

export async function setSceneCharactersAction(
  _previous: CharacterActionState | null,
  formData: FormData,
): Promise<CharacterActionState> {
  const user = await requireUser();

  const characterIds = formData
    .getAll("characterIds")
    .filter((value): value is string => typeof value === "string");

  const parsed = setSceneCharactersSchema.safeParse({
    projectId: field(formData, "projectId"),
    sceneId: field(formData, "sceneId"),
    characterIds,
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  try {
    const result = await setSceneCharacters(
      user.id,
      parsed.data.projectId,
      parsed.data.sceneId,
      parsed.data.characterIds,
    );
    revalidateProject(parsed.data.projectId);
    return {
      ok: true,
      message:
        result.characterIds.length === 0
          ? "Scene cast cleared."
          : `Scene cast saved (${result.characterIds.length}).`,
    };
  } catch (error) {
    return characterErrorState(error);
  }
}
