import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rm } from "node:fs/promises";
import path from "node:path";
import { LIMITS } from "@tinytots/shared";
import { prisma } from "@/lib/db";
import {
  addCharacterAsset,
  CharacterServiceError,
  createCharacter,
  deleteCharacter,
  deleteCharacterAsset,
  listCharacters,
  setSceneCharacters,
  updateCharacter,
} from "@/features/characters/service";
import { storageRoot, readStorageFile } from "@/lib/storage";
import { createTestProject, createTestUser, resetDatabase } from "./helpers";

const PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1s8AAAAASUVORK5CYII=",
  "base64",
);

async function setup() {
  const user = await createTestUser();
  const project = await createTestProject(user.id, "Character Test");
  const scene = await prisma.scene.create({
    data: { projectId: project.id, orderIndex: 1, title: "Opening" },
  });
  return { user, project, scene };
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(async () => {
  await rm(path.resolve(storageRoot()), { recursive: true, force: true }).catch(() => undefined);
});

describe("character service", () => {
  it("creates, lists and updates characters for the owner", async () => {
    const { user, project } = await setup();

    const character = await createCharacter(user.id, project.id, {
      name: "Milo",
      description: "A curious fox.",
      appearance: "Orange fur and a green scarf.",
    });

    expect(character).toMatchObject({ name: "Milo", appearance: "Orange fur and a green scarf." });

    const listed = await listCharacters(user.id, project.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(character.id);

    const updated = await updateCharacter(user.id, project.id, character.id, {
      name: "Milo the Brave",
      description: "A brave fox.",
      appearance: undefined,
    });
    expect(updated).toMatchObject({ name: "Milo the Brave", appearance: null });
  });

  it("enforces the per-project character limit", async () => {
    const { user, project } = await setup();

    for (let index = 0; index < LIMITS.charactersPerProject; index += 1) {
      await createCharacter(user.id, project.id, {
        name: `Character ${index}`,
        description: "Test cast member.",
      });
    }

    await expect(
      createCharacter(user.id, project.id, { name: "One too many", description: "Nope." }),
    ).rejects.toMatchObject({ code: "LIMIT_REACHED" });
  });

  it("keeps characters isolated between users", async () => {
    const { project } = await setup();
    const stranger = await createTestUser({ email: "stranger@example.test" });

    await expect(
      createCharacter(stranger.id, project.id, { name: "Hijack", description: "No." }),
    ).rejects.toBeInstanceOf(CharacterServiceError);
    await expect(listCharacters(stranger.id, project.id)).rejects.toBeInstanceOf(
      CharacterServiceError,
    );
  });

  it("stores a validated reference image and removes its file", async () => {
    const { user, project } = await setup();
    const character = await createCharacter(user.id, project.id, {
      name: "Pip",
      description: "A tiny bird.",
    });

    const asset = await addCharacterAsset(user.id, project.id, character.id, {
      bytes: PNG_BYTES,
      mimeType: "image/png",
    });

    expect(asset.mimeType).toBe("image/png");
    expect(asset.sizeBytes).toBe(PNG_BYTES.length);

    const stored = await prisma.characterAsset.findUnique({ where: { id: asset.id } });
    expect(stored?.width).toBe(1);
    expect(stored?.height).toBe(1);

    // The service writes the bytes under STORAGE_DIR, not just a database row.
    const written = await readStorageFile(asset.filePath);
    expect(written.equals(PNG_BYTES)).toBe(true);

    await deleteCharacterAsset(user.id, project.id, character.id, asset.id);
    expect(await prisma.characterAsset.findUnique({ where: { id: asset.id } })).toBeNull();
    await expect(readStorageFile(asset.filePath)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects unsupported types and oversized uploads", async () => {
    const { user, project } = await setup();
    const character = await createCharacter(user.id, project.id, {
      name: "Pip",
      description: "A tiny bird.",
    });

    await expect(
      addCharacterAsset(user.id, project.id, character.id, {
        bytes: Buffer.from("not an image"),
        mimeType: "text/plain",
      }),
    ).rejects.toMatchObject({ code: "INVALID" });

    await expect(
      addCharacterAsset(user.id, project.id, character.id, {
        bytes: Buffer.alloc(LIMITS.uploadMaxBytes + 1),
        mimeType: "image/png",
      }),
    ).rejects.toMatchObject({ code: "INVALID" });
  });

  it("assigns only characters from the same project to a scene", async () => {
    const { user, project, scene } = await setup();
    const otherProject = await createTestProject(user.id, "Other Project");

    const milo = await createCharacter(user.id, project.id, {
      name: "Milo",
      description: "A fox.",
    });
    const pip = await createCharacter(user.id, project.id, {
      name: "Pip",
      description: "A bird.",
    });
    const outsider = await createCharacter(user.id, otherProject.id, {
      name: "Zed",
      description: "Another project.",
    });

    const result = await setSceneCharacters(user.id, project.id, scene.id, [milo.id, pip.id]);
    expect(result.characterIds).toEqual([milo.id, pip.id]);

    const assigned = await prisma.scene.findUnique({
      where: { id: scene.id },
      include: { characters: true },
    });
    expect(assigned?.characters.map((character) => character.id).sort()).toEqual(
      [milo.id, pip.id].sort(),
    );

    await expect(
      setSceneCharacters(user.id, project.id, scene.id, [milo.id, outsider.id]),
    ).rejects.toMatchObject({ code: "INVALID" });
  });

  it("deletes a character and its database assets", async () => {
    const { user, project } = await setup();
    const character = await createCharacter(user.id, project.id, {
      name: "Milo",
      description: "A fox.",
    });
    await addCharacterAsset(user.id, project.id, character.id, {
      bytes: PNG_BYTES,
      mimeType: "image/png",
    });

    await deleteCharacter(user.id, project.id, character.id);
    expect(await prisma.character.findUnique({ where: { id: character.id } })).toBeNull();
    expect(await prisma.characterAsset.count({ where: { characterId: character.id } })).toBe(0);
  });
});
