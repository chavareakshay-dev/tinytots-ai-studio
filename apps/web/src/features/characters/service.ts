import { LIMITS } from "@tinytots/shared";
import { Prisma, prisma } from "@/lib/db";
import {
  deleteStorageFile,
  extensionForMime,
  isAllowedImageMime,
  readImageDimensions,
  writeStorageFile,
} from "@/lib/storage";

export class CharacterServiceError extends Error {
  readonly code: "NOT_FOUND" | "LIMIT_REACHED" | "INVALID";

  constructor(code: "NOT_FOUND" | "LIMIT_REACHED" | "INVALID", message: string) {
    super(message);
    this.name = "CharacterServiceError";
    this.code = code;
  }
}

const characterInclude = {
  assets: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.CharacterInclude;

export type CharacterWithAssets = Prisma.CharacterGetPayload<{ include: typeof characterInclude }>;

export type CharacterInput = {
  name: string;
  description: string;
  appearance?: string | null;
  voiceId?: string | null;
};

async function assertProject(userId: string, projectId: string): Promise<void> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId, deletedAt: null },
    select: { id: true },
  });
  if (!project) throw new CharacterServiceError("NOT_FOUND", "Project not found.");
}

async function assertCharacter(userId: string, projectId: string, characterId: string) {
  const character = await prisma.character.findFirst({
    where: { id: characterId, projectId, project: { userId, deletedAt: null } },
    include: characterInclude,
  });
  if (!character) throw new CharacterServiceError("NOT_FOUND", "Character not found.");
  return character;
}

async function touchProject(projectId: string): Promise<void> {
  await prisma.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
}

export async function listCharacters(
  userId: string,
  projectId: string,
): Promise<CharacterWithAssets[]> {
  await assertProject(userId, projectId);
  return prisma.character.findMany({
    where: { projectId },
    include: characterInclude,
    orderBy: { createdAt: "asc" },
  });
}

/** Every character the user owns, for the studio-wide library page. */
export async function listAllCharacters(userId: string) {
  return prisma.character.findMany({
    where: { project: { userId, deletedAt: null } },
    include: {
      assets: { orderBy: { createdAt: "asc" } },
      project: { select: { id: true, title: true } },
      _count: { select: { scenes: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
}

export async function createCharacter(
  userId: string,
  projectId: string,
  input: CharacterInput,
): Promise<CharacterWithAssets> {
  await assertProject(userId, projectId);

  const count = await prisma.character.count({ where: { projectId } });
  if (count >= LIMITS.charactersPerProject) {
    throw new CharacterServiceError(
      "LIMIT_REACHED",
      `This project already has the maximum of ${LIMITS.charactersPerProject} characters.`,
    );
  }

  const character = await prisma.character.create({
    data: {
      projectId,
      name: input.name,
      description: input.description,
      appearance: input.appearance ?? null,
      voiceId: input.voiceId ?? null,
    },
    include: characterInclude,
  });

  await touchProject(projectId);
  return character;
}

export async function updateCharacter(
  userId: string,
  projectId: string,
  characterId: string,
  input: CharacterInput,
): Promise<CharacterWithAssets> {
  await assertCharacter(userId, projectId, characterId);

  const character = await prisma.character.update({
    where: { id: characterId },
    data: {
      name: input.name,
      description: input.description,
      appearance: input.appearance ?? null,
      voiceId: input.voiceId ?? null,
    },
    include: characterInclude,
  });

  await touchProject(projectId);
  return character;
}

export async function deleteCharacter(
  userId: string,
  projectId: string,
  characterId: string,
): Promise<{ deleted: true }> {
  const character = await assertCharacter(userId, projectId, characterId);

  await prisma.character.delete({ where: { id: character.id } });
  await touchProject(projectId);

  // Database rows cascade; remove the files they pointed at as well.
  await Promise.allSettled(
    character.assets.map((asset) => deleteStorageFile(asset.filePath)),
  );

  return { deleted: true };
}

export interface CharacterAssetInput {
  bytes: Buffer;
  mimeType: string;
  originalName?: string;
}

/**
 * Stores a reference image under the configured storage root. Validation is
 * repeated on the server even though the client checks size and type first.
 */
export async function addCharacterAsset(
  userId: string,
  projectId: string,
  characterId: string,
  input: CharacterAssetInput,
): Promise<{ id: string; filePath: string; mimeType: string; sizeBytes: number }> {
  const character = await assertCharacter(userId, projectId, characterId);

  if (!isAllowedImageMime(input.mimeType)) {
    throw new CharacterServiceError(
      "INVALID",
      "Reference images must be PNG, JPEG or WebP.",
    );
  }

  if (input.bytes.length === 0) {
    throw new CharacterServiceError("INVALID", "The uploaded file is empty.");
  }

  if (input.bytes.length > LIMITS.uploadMaxBytes) {
    throw new CharacterServiceError(
      "INVALID",
      `Reference images must be smaller than ${Math.round(LIMITS.uploadMaxBytes / (1024 * 1024))} MB.`,
    );
  }

  const extension = extensionForMime(input.mimeType);
  if (!extension) {
    throw new CharacterServiceError("INVALID", "Unsupported image type.");
  }

  const relativePath = `characters/${character.id}/${crypto.randomUUID()}.${extension}`;
  await writeStorageFile(relativePath, input.bytes);

  const dimensions = readImageDimensions(input.bytes, input.mimeType);

  try {
    const asset = await prisma.characterAsset.create({
      data: {
        characterId: character.id,
        kind: "REFERENCE",
        filePath: relativePath,
        mimeType: input.mimeType,
        sizeBytes: input.bytes.length,
        width: dimensions?.width ?? null,
        height: dimensions?.height ?? null,
      },
      select: { id: true, filePath: true, mimeType: true, sizeBytes: true },
    });
    await touchProject(projectId);
    return asset;
  } catch (error) {
    await deleteStorageFile(relativePath).catch(() => undefined);
    throw error;
  }
}

export async function deleteCharacterAsset(
  userId: string,
  projectId: string,
  characterId: string,
  assetId: string,
): Promise<{ deleted: true }> {
  await assertCharacter(userId, projectId, characterId);

  const asset = await prisma.characterAsset.findFirst({
    where: { id: assetId, characterId },
  });
  if (!asset) throw new CharacterServiceError("NOT_FOUND", "Reference image not found.");

  await prisma.characterAsset.delete({ where: { id: asset.id } });
  await deleteStorageFile(asset.filePath);
  await touchProject(projectId);

  return { deleted: true };
}

/** Replaces the cast attached to a scene. Every id must belong to the project. */
export async function setSceneCharacters(
  userId: string,
  projectId: string,
  sceneId: string,
  characterIds: string[],
): Promise<{ characterIds: string[] }> {
  const scene = await prisma.scene.findFirst({
    where: { id: sceneId, projectId, project: { userId, deletedAt: null } },
    select: { id: true },
  });
  if (!scene) throw new CharacterServiceError("NOT_FOUND", "Scene not found.");

  const unique = [...new Set(characterIds)];
  if (unique.length > 0) {
    const found = await prisma.character.count({
      where: { id: { in: unique }, projectId },
    });
    if (found !== unique.length) {
      throw new CharacterServiceError(
        "INVALID",
        "One or more characters do not belong to this project.",
      );
    }
  }

  await prisma.scene.update({
    where: { id: scene.id },
    data: { characters: { set: unique.map((id) => ({ id })) } },
  });
  await touchProject(projectId);

  return { characterIds: unique };
}
