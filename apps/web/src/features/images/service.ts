import type { GenerationMeta, ImageProvider } from "@tinytots/ai-core";
import { imageDimensions, LIMITS } from "@tinytots/shared";
import type { GeneratedImage } from "@tinytots/database";
import { Prisma, prisma } from "@/lib/db";
import { decodeDataUri, deleteStorageFile, extensionForMime, writeStorageFile } from "@/lib/storage";
import { assertQuota } from "@/features/billing/service";

export class ImageServiceError extends Error {
  readonly code: "NOT_FOUND" | "PROVIDER_FAILED" | "INVALID" | "LIMIT_REACHED";

  constructor(
    code: "NOT_FOUND" | "PROVIDER_FAILED" | "INVALID" | "LIMIT_REACHED",
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "ImageServiceError";
    this.code = code;
  }
}

const sceneInclude = {
  characters: true,
  generatedImages: { orderBy: { createdAt: "desc" } },
  project: { select: { id: true, title: true, aspectRatio: true, resolution: true } },
} satisfies Prisma.SceneInclude;

type SceneForImages = Prisma.SceneGetPayload<{ include: typeof sceneInclude }>;

async function loadScene(
  userId: string,
  projectId: string,
  sceneId: string,
): Promise<SceneForImages> {
  const scene = await prisma.scene.findFirst({
    where: { id: sceneId, projectId, project: { userId, deletedAt: null } },
    include: sceneInclude,
  });
  if (!scene) throw new ImageServiceError("NOT_FOUND", "Scene not found.");
  return scene;
}

export function buildSceneImagePrompt(scene: {
  title: string | null;
  description: string | null;
  visualPrompt: string | null;
  characters: Array<{ name: string; description: string; appearance: string | null }>;
}): string {
  const base =
    scene.visualPrompt?.trim() ||
    scene.description?.trim() ||
    scene.title?.trim() ||
    "A gentle scene from a children's story";

  const cast =
    scene.characters.length > 0
      ? `Characters: ${scene.characters
          .map((character) => {
            const look = character.appearance?.trim() || character.description;
            return `${character.name} — ${look}`;
          })
          .join("; ")}.`
      : "";

  return [
    base,
    cast,
    "Flat 2D children's animation still, soft warm colours, gentle lighting, expressive faces, consistent character design, no text, no watermark, no logos.",
  ]
    .filter(Boolean)
    .join(" ");
}

async function logUsage(
  userId: string,
  projectId: string,
  input: {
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
        kind: "IMAGE",
        provider: input.provider,
        status: input.status,
        units: input.units,
        costCents: 0,
        errorCode: input.errorCode ?? null,
        metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
      },
    });
  } catch (error) {
    console.error("[images] failed to write usage log", error);
  }
}

export type GenerateImagesResult = {
  images: GeneratedImage[];
  selectedId: string | null;
  meta: GenerationMeta;
};

export type GenerateImageOptions = {
  prompt?: string;
  negativePrompt?: string;
  seed?: number;
};

/**
 * Generates new image versions for one scene. Existing images are kept as
 * history; regeneration never overwrites an earlier result.
 */
export async function generateSceneImages(
  userId: string,
  projectId: string,
  sceneId: string,
  input: GenerateImageOptions,
  provider: ImageProvider,
): Promise<GenerateImagesResult> {
  const scene = await loadScene(userId, projectId, sceneId);

  await assertQuota(userId, "IMAGE");

  if (scene.generatedImages.length >= LIMITS.imagesPerScene) {
    throw new ImageServiceError(
      "LIMIT_REACHED",
      `This scene already has ${LIMITS.imagesPerScene} images. Delete a version before generating more.`,
    );
  }

  if (!provider.isAvailable()) {
    throw new ImageServiceError(
      "PROVIDER_FAILED",
      provider.descriptor.reason ?? "The selected image provider is not available.",
    );
  }

  const prompt = input.prompt?.trim() || buildSceneImagePrompt(scene);
  const dimensions = imageDimensions(scene.project.aspectRatio, scene.project.resolution);

  let generated;
  try {
    generated = await provider.generateImage({
      prompt,
      negativePrompt: input.negativePrompt,
      width: dimensions.width,
      height: dimensions.height,
      seed: input.seed,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The image provider did not return a result.";
    await logUsage(userId, projectId, {
      status: "FAILED",
      provider: provider.descriptor.id,
      units: 1,
      errorCode: "PROVIDER_ERROR",
      metadata: { message: message.slice(0, 500) },
    });
    throw new ImageServiceError("PROVIDER_FAILED", message, { cause: error });
  }

  const writtenPaths: string[] = [];

  try {
    const result = await prisma.$transaction(async (tx) => {
      const hasSelected = scene.generatedImages.some((image) => image.isSelected);
      const created: GeneratedImage[] = [];

      for (const draft of generated.images) {
        let filePath = draft.filePath;
        let previewDataUri = draft.previewDataUri;

        // Real providers return inline data so the service controls storage;
        // mock providers keep their labelled SVG inline and write no file.
        if (!generated.meta.isMock && previewDataUri) {
          const decoded = decodeDataUri(previewDataUri);
          if (decoded) {
            const extension = extensionForMime(decoded.mimeType) ?? "png";
            const relativePath = `images/${scene.id}/${crypto.randomUUID()}.${extension}`;
            await writeStorageFile(relativePath, decoded.bytes);
            writtenPaths.push(relativePath);
            filePath = relativePath;
            previewDataUri = null;
          }
        }

        const image = await tx.generatedImage.create({
          data: {
            sceneId: scene.id,
            provider: generated.meta.provider,
            model: generated.meta.model ?? null,
            prompt,
            negativePrompt: input.negativePrompt ?? null,
            filePath,
            previewDataUri,
            width: draft.width,
            height: draft.height,
            // Defensive clamp: the database stores a signed 32-bit integer.
            seed: Number.isFinite(draft.seed)
              ? Math.abs(Math.trunc(draft.seed)) % 2_147_483_647
              : null,
            status: "COMPLETED",
            isSelected: false,
            durationMs: generated.meta.durationMs,
            metadataJson: JSON.stringify({
              isMock: generated.meta.isMock,
              simulated: generated.meta.simulated,
              note: generated.meta.note ?? null,
            }),
          },
        });
        created.push(image);
      }

      const first = created[0];
      if (!hasSelected && first) {
        await tx.generatedImage.update({
          where: { id: first.id },
          data: { isSelected: true },
        });
        first.isSelected = true;
      }

      await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });

      await tx.usageLog.create({
        data: {
          userId,
          projectId,
          kind: "IMAGE",
          provider: generated.meta.provider,
          status: "SUCCESS",
          units: created.length,
          costCents: 0,
          metadataJson: JSON.stringify({
            model: generated.meta.model ?? null,
            isMock: generated.meta.isMock,
            simulated: generated.meta.simulated,
            sceneId: scene.id,
            imageCount: created.length,
            durationMs: generated.meta.durationMs,
          }),
        },
      });

      return {
        images: created,
        selectedId: created.find((image) => image.isSelected)?.id ?? null,
      };
    });

    return { ...result, meta: generated.meta };
  } catch (error) {
    await Promise.allSettled(writtenPaths.map((relativePath) => deleteStorageFile(relativePath)));
    throw error;
  }
}

export async function selectSceneImage(
  userId: string,
  projectId: string,
  sceneId: string,
  imageId: string,
): Promise<{ selectedId: string }> {
  const image = await prisma.generatedImage.findFirst({
    where: {
      id: imageId,
      sceneId,
      scene: { projectId, project: { userId, deletedAt: null } },
    },
    select: { id: true },
  });
  if (!image) throw new ImageServiceError("NOT_FOUND", "Image not found.");

  await prisma.$transaction(async (tx) => {
    await tx.generatedImage.updateMany({
      where: { sceneId, isSelected: true },
      data: { isSelected: false },
    });
    await tx.generatedImage.update({ where: { id: image.id }, data: { isSelected: true } });
    await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
  });

  return { selectedId: image.id };
}

export async function deleteSceneImage(
  userId: string,
  projectId: string,
  sceneId: string,
  imageId: string,
): Promise<{ deleted: true; selectedId: string | null }> {
  const image = await prisma.generatedImage.findFirst({
    where: {
      id: imageId,
      sceneId,
      scene: { projectId, project: { userId, deletedAt: null } },
    },
  });
  if (!image) throw new ImageServiceError("NOT_FOUND", "Image not found.");

  const selectedId = await prisma.$transaction(async (tx) => {
    await tx.generatedImage.delete({ where: { id: image.id } });

    let nextSelected: string | null = null;
    if (image.isSelected) {
      const replacement = await tx.generatedImage.findFirst({
        where: { sceneId },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (replacement) {
        await tx.generatedImage.update({
          where: { id: replacement.id },
          data: { isSelected: true },
        });
        nextSelected = replacement.id;
      }
    } else {
      const current = await tx.generatedImage.findFirst({
        where: { sceneId, isSelected: true },
        select: { id: true },
      });
      nextSelected = current?.id ?? null;
    }

    await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
    return nextSelected;
  });

  if (image.filePath) await deleteStorageFile(image.filePath);

  return { deleted: true, selectedId };
}

export async function listSelectedImages(userId: string) {
  return prisma.generatedImage.findMany({
    where: {
      isSelected: true,
      status: "COMPLETED",
      scene: { project: { userId, deletedAt: null } },
    },
    include: {
      scene: {
        select: {
          id: true,
          orderIndex: true,
          title: true,
          project: { select: { id: true, title: true } },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
}
