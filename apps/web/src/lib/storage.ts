import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getEnv } from "@/lib/env";

/**
 * Local media storage for uploaded references and real generated images.
 *
 * Paths stored in the database are always relative to the storage root; the
 * absolute root never leaves the server. Every read resolves inside the root,
 * so a tampered path cannot escape it.
 */

export const ALLOWED_IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

const EXTENSIONS: Record<AllowedImageMimeType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  webm: "video/webm",
};

let cachedRoot: string | null = null;

/** Walks up to the workspace root so STORAGE_DIR resolves the same way everywhere. */
function workspaceRoot(): string {
  let directory = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    try {
      const manifest = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8")) as {
        workspaces?: unknown;
      };
      if (manifest.workspaces) return directory;
    } catch {
      // Keep walking; not every parent directory has a package.json.
    }
    const parent = path.dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return process.cwd();
}

export function storageRoot(): string {
  if (cachedRoot) return cachedRoot;
  const configured = getEnv().STORAGE_DIR;
  cachedRoot = path.isAbsolute(configured)
    ? path.normalize(configured)
    : path.resolve(workspaceRoot(), configured);
  return cachedRoot;
}

export function resolveStoragePath(relativePath: string): string {
  const root = storageRoot();
  const resolved = path.resolve(root, relativePath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error("Storage path escaped the configured root.");
  }
  return resolved;
}

export function extensionForMime(mimeType: string): string | null {
  return EXTENSIONS[mimeType as AllowedImageMimeType] ?? null;
}

const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
};

export function extensionForAudioMime(mimeType: string): string | null {
  return AUDIO_EXTENSIONS[mimeType] ?? null;
}

export function isAllowedAudioMime(mimeType: string): boolean {
  return mimeType.startsWith("audio/");
}

export function mimeForPath(filePath: string): string {
  const extension = filePath.toLowerCase().split(".").pop() ?? "";
  return MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
}

export function isAllowedImageMime(mimeType: string): mimeType is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
}

export interface DecodedDataUri {
  mimeType: string;
  bytes: Buffer;
}

/** Decodes a base64 data URI; returns null for anything else. */
export function decodeDataUri(dataUri: string): DecodedDataUri | null {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUri);
  if (!match) return null;

  const mimeType = match[1] ?? "";
  const base64 = match[2] ?? "";
  try {
    return { mimeType, bytes: Buffer.from(base64.replace(/\s/g, ""), "base64") };
  } catch {
    return null;
  }
}

export async function writeStorageFile(relativePath: string, bytes: Uint8Array): Promise<void> {
  const target = resolveStoragePath(relativePath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
}

export async function readStorageFile(relativePath: string): Promise<Buffer> {
  return readFile(resolveStoragePath(relativePath));
}

/** Missing files are not an error: a row may outlive a manually deleted file. */
export async function deleteStorageFile(relativePath: string): Promise<void> {
  try {
    await unlink(resolveStoragePath(relativePath));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw error;
  }
}

/** Minimal PNG/JPEG dimension reader. WebP dimensions stay null for now. */
export function readImageDimensions(
  bytes: Buffer,
  mimeType: string,
): { width: number; height: number } | null {
  if (mimeType === "image/png") {
    if (bytes.length < 24) return null;
    const signature = bytes.subarray(0, 8).toString("hex");
    if (signature !== "89504e470d0a1a0a") return null;
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }

  if (mimeType === "image/jpeg") {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1] ?? 0;
      const length = bytes.readUInt16BE(offset + 2);
      const isStartOfFrame =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isStartOfFrame) {
        return {
          height: bytes.readUInt16BE(offset + 5),
          width: bytes.readUInt16BE(offset + 7),
        };
      }
      offset += 2 + Math.max(length, 2);
    }
  }

  return null;
}
