import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { notFound, unauthorized } from "@/lib/api";
import { prisma } from "@/lib/db";
import { mimeForPath, readStorageFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ kind: string; id: string }> };

/**
 * Serves locally stored media only to its owner. Paths never appear in a URL:
 * the route looks the record up, checks project ownership, then reads the file.
 */
export async function GET(request: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const { kind, id } = await params;

  if (kind === "image") {
    const image = await prisma.generatedImage.findFirst({
      where: { id, scene: { project: { userId: user.id, deletedAt: null } } },
      select: { filePath: true },
    });

    if (!image?.filePath) return notFound();
    return serveFile(request, image.filePath);
  }

  if (kind === "character") {
    const asset = await prisma.characterAsset.findFirst({
      where: { id, character: { project: { userId: user.id, deletedAt: null } } },
      select: { filePath: true },
    });

    if (!asset?.filePath) return notFound();
    return serveFile(request, asset.filePath);
  }

  if (kind === "voiceover") {
    const voiceover = await prisma.voiceover.findFirst({
      where: { id, scene: { project: { userId: user.id, deletedAt: null } } },
      select: { filePath: true },
    });

    if (!voiceover?.filePath) return notFound();
    return serveFile(request, voiceover.filePath);
  }

  if (kind === "audio") {
    const asset = await prisma.audioAsset.findFirst({
      where: { id, project: { userId: user.id, deletedAt: null } },
      select: { filePath: true },
    });

    if (!asset?.filePath) return notFound();
    return serveFile(request, asset.filePath);
  }

  if (kind === "render") {
    const job = await prisma.renderingJob.findFirst({
      where: { id, userId: user.id, status: "COMPLETED" },
      select: { outputPath: true },
    });

    if (!job?.outputPath) return notFound();
    return serveFile(request, job.outputPath, "video/mp4");
  }

  return notFound();
}

async function serveFile(
  request: Request,
  filePath: string,
  contentType = mimeForPath(filePath),
): Promise<Response> {
  const bytes = await readStorageFile(filePath).catch(() => null);
  if (!bytes) return notFound();

  const headers = new Headers({
    "content-type": contentType,
    "cache-control": "private, max-age=3600",
    "x-content-type-options": "nosniff",
    "accept-ranges": "bytes",
  });

  const range = request.headers.get("range");
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), bytes.length - 1) : bytes.length - 1;

      if (Number.isFinite(start) && start <= end && start < bytes.length) {
        const slice = bytes.subarray(start, end + 1);
        headers.set("content-range", `bytes ${start}-${end}/${bytes.length}`);
        headers.set("content-length", String(slice.length));
        return new NextResponse(new Uint8Array(slice), { status: 206, headers });
      }
      headers.set("content-range", `bytes */${bytes.length}`);
      return new NextResponse(null, { status: 416, headers });
    }
  }

  headers.set("content-length", String(bytes.length));
  return new NextResponse(new Uint8Array(bytes), { headers });
}
