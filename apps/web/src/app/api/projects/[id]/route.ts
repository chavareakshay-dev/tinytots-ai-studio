import { getCurrentUser } from "@/lib/auth/session";
import {
  isSameOrigin,
  jsonData,
  jsonError,
  notFound,
  readJsonBody,
  tooManyRequests,
  unauthorized,
} from "@/lib/api";
import { consumeRateLimit } from "@/lib/rate-limit";
import { fieldErrorsFrom, updateProjectSchema } from "@tinytots/validation";
import {
  deleteProject,
  getProject,
  ProjectServiceError,
  updateProject,
} from "@/features/projects/service";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const project = await getProject(user.id, id);
  if (!project) return notFound();

  return jsonData({
    id: project.id,
    title: project.title,
    description: project.description,
    status: project.status,
    language: project.language,
    targetAge: project.targetAge,
    aspectRatio: project.aspectRatio,
    resolution: project.resolution,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
    script: project.script
      ? {
          id: project.script.id,
          content: project.script.content,
          source: project.script.source,
          wordCount: project.script.wordCount,
        }
      : null,
    counts: {
      scenes: project._count.scenes,
      characters: project._count.characters,
    },
  });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!isSameOrigin(request)) {
    return jsonError("INVALID_ORIGIN", "Cross-origin requests are not allowed.", 403);
  }

  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const limit = await consumeRateLimit("api", `api:${user.id}`);
  if (!limit.allowed) return tooManyRequests();

  const { id } = await params;
  const body = await readJsonBody(request);
  if (!body || typeof body !== "object") {
    return jsonError("INVALID_BODY", "Expected a JSON object.", 400);
  }

  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      "Please correct the highlighted fields.",
      422,
      fieldErrorsFrom(parsed.error),
    );
  }

  try {
    await updateProject(user.id, id, parsed.data);
    return jsonData({ ok: true });
  } catch (error) {
    if (error instanceof ProjectServiceError) return notFound();
    console.error("[api/projects] update failed", error);
    return jsonError("PROJECT_UPDATE_FAILED", "Could not update the project.", 400);
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isSameOrigin(request)) {
    return jsonError("INVALID_ORIGIN", "Cross-origin requests are not allowed.", 403);
  }

  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const limit = await consumeRateLimit("api", `api:${user.id}`);
  if (!limit.allowed) return tooManyRequests();

  const { id } = await params;

  try {
    await deleteProject(user.id, id);
    return jsonData({ ok: true });
  } catch (error) {
    if (error instanceof ProjectServiceError) return notFound();
    console.error("[api/projects] delete failed", error);
    return jsonError("PROJECT_DELETE_FAILED", "Could not delete the project.", 400);
  }
}
