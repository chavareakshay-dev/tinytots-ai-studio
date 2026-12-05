import { getCurrentUser } from "@/lib/auth/session";
import {
  isSameOrigin,
  jsonData,
  jsonError,
  readJsonBody,
  tooManyRequests,
  unauthorized,
} from "@/lib/api";
import { consumeRateLimit } from "@/lib/rate-limit";
import { createProjectSchema, fieldErrorsFrom, projectListQuerySchema } from "@tinytots/validation";
import { createProject, listProjects } from "@/features/projects/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const limit = await consumeRateLimit("api", `api:${user.id}`);
  if (!limit.allowed) return tooManyRequests();

  const url = new URL(request.url);
  const parsed = projectListQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return jsonError("VALIDATION_ERROR", "Invalid query parameters.", 422, fieldErrorsFrom(parsed.error));
  }

  const projects = await listProjects(user.id, parsed.data);

  return jsonData({
    items: projects.map((project) => ({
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
      counts: {
        scenes: project._count.scenes,
        characters: project._count.characters,
      },
    })),
    total: projects.length,
  });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return jsonError("INVALID_ORIGIN", "Cross-origin requests are not allowed.", 403);
  }

  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const limit = await consumeRateLimit("api", `api:${user.id}`);
  if (!limit.allowed) return tooManyRequests();

  const body = await readJsonBody(request);
  if (!body || typeof body !== "object") {
    return jsonError("INVALID_BODY", "Expected a JSON object.", 400);
  }

  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      "Please correct the highlighted fields.",
      422,
      fieldErrorsFrom(parsed.error),
    );
  }

  try {
    const project = await createProject(user.id, parsed.data);
    return jsonData({ id: project.id }, 201);
  } catch (error) {
    console.error("[api/projects] create failed", error);
    return jsonError("PROJECT_CREATE_FAILED", "Could not create the project.", 400);
  }
}
