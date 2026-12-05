import { Prisma, prisma } from "@/lib/db";
import { LIMITS } from "@tinytots/shared";
import type { CreateProjectInput, UpdateProjectInput } from "@tinytots/validation";
import { assertQuota } from "@/features/billing/service";

export class ProjectServiceError extends Error {
  readonly code: "NOT_FOUND" | "LIMIT_REACHED";

  constructor(code: "NOT_FOUND" | "LIMIT_REACHED", message: string) {
    super(message);
    this.name = "ProjectServiceError";
    this.code = code;
  }
}

const listInclude = {
  _count: { select: { scenes: true, characters: true } },
} satisfies Prisma.ProjectInclude;

export type ProjectListItem = Prisma.ProjectGetPayload<{ include: typeof listInclude }>;

export async function listProjects(
  userId: string,
  options: { q?: string; status?: string; limit?: number } = {},
): Promise<ProjectListItem[]> {
  const q = options.q?.trim();

  return prisma.project.findMany({
    where: {
      userId,
      deletedAt: null,
      ...(options.status ? { status: options.status } : {}),
      ...(q
        ? {
            OR: [{ title: { contains: q } }, { description: { contains: q } }],
          }
        : {}),
    },
    include: listInclude,
    orderBy: { updatedAt: "desc" },
    take: options.limit ?? 50,
  });
}

export async function getProject(userId: string, projectId: string) {
  return prisma.project.findFirst({
    where: { id: projectId, userId, deletedAt: null },
    include: {
      script: true,
      characters: {
        include: { assets: { orderBy: { createdAt: "asc" } } },
        orderBy: { createdAt: "asc" },
      },
      audioAssets: { orderBy: { createdAt: "asc" } },
      renderingJobs: { orderBy: { createdAt: "desc" }, take: 8 },
      scenes: {
        orderBy: { orderIndex: "asc" },
        include: {
          characters: { select: { id: true, name: true, voiceId: true } },
          generatedImages: { orderBy: { createdAt: "desc" } },
          generatedVideos: { orderBy: { createdAt: "desc" } },
          voiceover: true,
        },
      },
      ...listInclude,
    },
  });
}

export async function countProjects(userId: string): Promise<number> {
  return prisma.project.count({ where: { userId, deletedAt: null } });
}

export async function createProject(
  userId: string,
  input: CreateProjectInput,
): Promise<{ id: string }> {
  await assertQuota(userId, "PROJECTS");

  const total = await countProjects(userId);
  if (total >= LIMITS.projectsPerUser) {
    throw new ProjectServiceError(
      "LIMIT_REACHED",
      `You have reached the ${LIMITS.projectsPerUser}-project limit for this workspace.`,
    );
  }

  return prisma.project.create({
    data: {
      userId,
      title: input.title,
      description: input.description ?? null,
      language: input.language,
      targetAge: input.targetAge ?? null,
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      status: "DRAFT",
    },
    select: { id: true },
  });
}

export async function updateProject(
  userId: string,
  projectId: string,
  input: UpdateProjectInput,
): Promise<void> {
  const { count } = await prisma.project.updateMany({
    where: { id: projectId, userId, deletedAt: null },
    data: {
      title: input.title,
      description: input.description,
      language: input.language,
      targetAge: input.targetAge,
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      status: input.status,
    },
  });

  if (count === 0) {
    throw new ProjectServiceError("NOT_FOUND", "Project not found.");
  }
}

export async function duplicateProject(userId: string, projectId: string): Promise<{ id: string }> {
  const source = await prisma.project.findFirst({
    where: { id: projectId, userId, deletedAt: null },
  });

  if (!source) {
    throw new ProjectServiceError("NOT_FOUND", "Project not found.");
  }

  await assertQuota(userId, "PROJECTS");

  const total = await countProjects(userId);
  if (total >= LIMITS.projectsPerUser) {
    throw new ProjectServiceError(
      "LIMIT_REACHED",
      `You have reached the ${LIMITS.projectsPerUser}-project limit for this workspace.`,
    );
  }

  const copyTitle = `${source.title} (copy)`.slice(0, LIMITS.projectTitleMax);
  return prisma.project.create({
    data: {
      userId,
      title: copyTitle,
      description: source.description,
      language: source.language,
      targetAge: source.targetAge,
      aspectRatio: source.aspectRatio,
      resolution: source.resolution,
      status: "DRAFT",
    },
    select: { id: true },
  });
}

/** Soft delete keeps history and makes accidental deletion recoverable. */
export async function deleteProject(userId: string, projectId: string): Promise<void> {
  const { count } = await prisma.project.updateMany({
    where: { id: projectId, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (count === 0) {
    throw new ProjectServiceError("NOT_FOUND", "Project not found.");
  }
}

export async function getProjectStatusCounts(userId: string) {
  const rows = await prisma.project.groupBy({
    by: ["status"],
    where: { userId, deletedAt: null },
    _count: { _all: true },
  });

  return Object.fromEntries(rows.map((row) => [row.status, row._count._all])) as Record<string, number>;
}
