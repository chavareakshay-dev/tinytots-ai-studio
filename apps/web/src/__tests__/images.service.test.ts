import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { ImageProvider } from "@tinytots/ai-core";
import { MockImageProvider } from "@tinytots/ai-core";
import { prisma } from "@/lib/db";
import { readStorageFile, storageRoot } from "@/lib/storage";
import { createCharacter, setSceneCharacters } from "@/features/characters/service";
import { BillingServiceError } from "@/features/billing/service";
import {
  buildSceneImagePrompt,
  deleteSceneImage,
  generateSceneImages,
  ImageServiceError,
  selectSceneImage,
} from "@/features/images/service";
import { createTestProject, createTestUser, resetDatabase } from "./helpers";

const PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1s8AAAAASUVORK5CYII=",
  "base64",
);

async function setup() {
  const user = await createTestUser();
  const project = await createTestProject(user.id, "Image Test");
  const scene = await prisma.scene.create({
    data: {
      projectId: project.id,
      orderIndex: 1,
      title: "Moonlit clearing",
      description: "A small fox looks up at the moon.",
      visualPrompt: "Flat 2D forest at night, a small fox looking up, no text",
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

describe("image service", () => {
  it("generates labelled mock images, selects the first and logs usage", async () => {
    const { user, project, scene } = await setup();

    const result = await generateSceneImages(
      user.id,
      project.id,
      scene.id,
      {},
      new MockImageProvider(),
    );

    expect(result.meta.isMock).toBe(true);
    expect(result.images).toHaveLength(2);
    expect(result.selectedId).toBe(result.images[0]?.id);
    expect(result.images[0]?.previewDataUri).toMatch(/^data:image\/svg\+xml/);
    expect(result.images[0]?.filePath).toBeNull();

    const stored = await prisma.generatedImage.findMany({
      where: { sceneId: scene.id },
      orderBy: { createdAt: "asc" },
    });
    expect(stored).toHaveLength(2);
    expect(stored.filter((image) => image.isSelected)).toHaveLength(1);
    expect(stored[0]?.provider).toBe("mock");
    expect(stored[0]?.width).toBe(1920);
    expect(stored[0]?.height).toBe(1080);

    const logs = await prisma.usageLog.findMany({ where: { projectId: project.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ kind: "IMAGE", provider: "mock", status: "SUCCESS", units: 2 });
  });

  it("refuses to generate past the plan's image allowance", async () => {
    const { user, project, scene } = await setup();

    // FREE includes 40 images per month; exhaust the allowance.
    await prisma.usageLog.create({
      data: { userId: user.id, kind: "IMAGE", provider: "mock", status: "SUCCESS", units: 40 },
    });

    const error = await generateSceneImages(
      user.id,
      project.id,
      scene.id,
      {},
      new MockImageProvider(),
    ).catch((e) => e);

    expect(error).toBeInstanceOf(BillingServiceError);
    expect(error.code).toBe("UPGRADE_REQUIRED");
    expect(error.message).toContain("40 images");

    // No image rows and no extra usage were written for the blocked attempt.
    expect(await prisma.generatedImage.count({ where: { sceneId: scene.id } })).toBe(0);
    expect(await prisma.usageLog.count({ where: { userId: user.id } })).toBe(1);
  });

  it("keeps the selected version when regenerating and preserves history", async () => {
    const { user, project, scene } = await setup();
    const provider = new MockImageProvider();

    const first = await generateSceneImages(user.id, project.id, scene.id, {}, provider);
    const secondVersion = first.images[1]!;
    await selectSceneImage(user.id, project.id, scene.id, secondVersion.id);

    const regenerated = await generateSceneImages(
      user.id,
      project.id,
      scene.id,
      { prompt: "A closer shot of the fox" },
      provider,
    );
    expect(regenerated.images).toHaveLength(2);

    const all = await prisma.generatedImage.findMany({ where: { sceneId: scene.id } });
    expect(all).toHaveLength(4);
    const selected = all.filter((image) => image.isSelected);
    expect(selected).toHaveLength(1);
    expect(selected[0]?.id).toBe(secondVersion.id);
  });

  it("changes the selected image and promotes the newest when it is deleted", async () => {
    const { user, project, scene } = await setup();
    const result = await generateSceneImages(
      user.id,
      project.id,
      scene.id,
      {},
      new MockImageProvider(),
    );
    const [first, second] = result.images;

    await selectSceneImage(user.id, project.id, scene.id, second!.id);
    expect(
      (await prisma.generatedImage.findUnique({ where: { id: second!.id } }))?.isSelected,
    ).toBe(true);

    const deleted = await deleteSceneImage(user.id, project.id, scene.id, second!.id);
    expect(deleted.selectedId).toBe(first!.id);
    expect(
      (await prisma.generatedImage.findUnique({ where: { id: first!.id } }))?.isSelected,
    ).toBe(true);
  });

  it("includes assigned characters in the generated prompt", async () => {
    const { user, project, scene } = await setup();
    const character = await createCharacter(user.id, project.id, {
      name: "Milo",
      description: "A curious fox.",
      appearance: "Orange fur and a green scarf",
    });
    await setSceneCharacters(user.id, project.id, scene.id, [character.id]);

    const result = await generateSceneImages(
      user.id,
      project.id,
      scene.id,
      {},
      new MockImageProvider(),
    );

    expect(result.images[0]?.prompt).toContain("Milo");
    expect(result.images[0]?.prompt).toContain("Orange fur and a green scarf");
    expect(result.images[0]?.prompt).toContain("no text");
  });

  it("writes real provider images to storage and clears the inline preview", async () => {
    const { user, project, scene } = await setup();
    const real: ImageProvider = {
      descriptor: {
        id: "comfyui",
        name: "ComfyUI",
        kind: "image",
        isMock: false,
        availability: "available",
        requiredEnv: [],
      },
      isAvailable: () => true,
      generateImage: async (request) => ({
        images: [
          {
            filePath: null,
            previewDataUri: `data:image/png;base64,${PNG_BYTES.toString("base64")}`,
            width: request.width,
            height: request.height,
            seed: 7,
          },
        ],
        meta: {
          provider: "comfyui",
          model: "test-workflow",
          isMock: false,
          simulated: false,
          durationMs: 5,
          note: "test",
        },
      }),
    };

    const result = await generateSceneImages(user.id, project.id, scene.id, {}, real);
    const image = result.images[0]!;

    expect(image.previewDataUri).toBeNull();
    expect(image.filePath).toMatch(/^images\//);
    expect((await readStorageFile(image.filePath!)).equals(PNG_BYTES)).toBe(true);

    await deleteSceneImage(user.id, project.id, scene.id, image.id);
    await expect(readStorageFile(image.filePath!)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("records a failed usage entry and stores nothing when the provider fails", async () => {
    const { user, project, scene } = await setup();
    const failing: ImageProvider = {
      descriptor: {
        id: "broken",
        name: "Broken image provider",
        kind: "image",
        isMock: false,
        availability: "available",
        requiredEnv: [],
      },
      isAvailable: () => true,
      generateImage: async () => {
        throw new Error("GPU caught fire");
      },
    };

    await expect(
      generateSceneImages(user.id, project.id, scene.id, {}, failing),
    ).rejects.toMatchObject({ code: "PROVIDER_FAILED" });

    expect(await prisma.generatedImage.count({ where: { sceneId: scene.id } })).toBe(0);
    const logs = await prisma.usageLog.findMany({ where: { projectId: project.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ kind: "IMAGE", provider: "broken", status: "FAILED" });
  });

  it("keeps images isolated between users", async () => {
    const { user, project, scene } = await setup();
    const stranger = await createTestUser({ email: "image-stranger@example.test" });

    await expect(
      generateSceneImages(stranger.id, project.id, scene.id, {}, new MockImageProvider()),
    ).rejects.toBeInstanceOf(ImageServiceError);
    expect(await prisma.generatedImage.count({ where: { sceneId: scene.id } })).toBe(0);

    const result = await generateSceneImages(
      user.id,
      project.id,
      scene.id,
      {},
      new MockImageProvider(),
    );
    await expect(
      selectSceneImage(stranger.id, project.id, scene.id, result.images[0]!.id),
    ).rejects.toBeInstanceOf(ImageServiceError);
  });

  it("builds a deterministic prompt from scene text when no override is given", () => {
    const prompt = buildSceneImagePrompt({
      title: "Opening",
      description: "A fox in the snow.",
      visualPrompt: null,
      characters: [],
    });
    expect(prompt).toContain("A fox in the snow.");
    expect(prompt).toContain("no text");
  });
});
