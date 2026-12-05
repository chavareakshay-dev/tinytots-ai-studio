import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  ProjectServiceError,
  countProjects,
  createProject,
  deleteProject,
  duplicateProject,
  getProject,
  getProjectStatusCounts,
  listProjects,
  updateProject,
} from "@/features/projects/service";
import { createTestProject, createTestUser, resetDatabase } from "./helpers";

beforeEach(async () => {
  await resetDatabase();
});

describe("project service", () => {
  it("creates a draft owned by the user and lists it with counts", async () => {
    const user = await createTestUser();
    const created = await createProject(user.id, {
      title: "The Little Cloud",
      description: "A gentle story",
      language: "en",
      targetAge: "5-7",
      aspectRatio: "16:9",
      resolution: "1080p",
    });

    const project = await getProject(user.id, created.id);
    expect(project).toMatchObject({
      title: "The Little Cloud",
      status: "DRAFT",
      language: "en",
    });
    expect(project?._count).toEqual({ scenes: 0, characters: 0 });

    const list = await listProjects(user.id);
    expect(list).toHaveLength(1);
    expect(await countProjects(user.id)).toBe(1);
  });

  it("searches by title and filters by status", async () => {
    const user = await createTestUser();
    await createProject(user.id, {
      title: "Moon Garden",
      description: undefined,
      language: "en",
      aspectRatio: "16:9",
      resolution: "1080p",
    });
    const second = await createProject(user.id, {
      title: "Sunny Meadow",
      description: undefined,
      language: "en",
      aspectRatio: "16:9",
      resolution: "1080p",
    });
    await updateProject(user.id, second.id, { status: "IN_PROGRESS" });

    expect((await listProjects(user.id, { q: "moon" })).map((item) => item.title)).toEqual([
      "Moon Garden",
    ]);
    expect((await listProjects(user.id, { status: "IN_PROGRESS" }))[0]?.id).toBe(second.id);

    const counts = await getProjectStatusCounts(user.id);
    expect(counts).toMatchObject({ DRAFT: 1, IN_PROGRESS: 1 });
  });

  it("keeps projects isolated between users", async () => {
    const owner = await createTestUser({ email: "owner@example.test" });
    const stranger = await createTestUser({ email: "stranger@example.test" });
    const project = await createTestProject(owner.id);

    expect(await getProject(stranger.id, project.id)).toBeNull();
    expect(await listProjects(stranger.id)).toHaveLength(0);

    await expect(
      updateProject(stranger.id, project.id, { title: "Hijacked" }),
    ).rejects.toBeInstanceOf(ProjectServiceError);

    await expect(deleteProject(stranger.id, project.id)).rejects.toBeInstanceOf(
      ProjectServiceError,
    );

    // The owner's project is untouched.
    expect((await getProject(owner.id, project.id))?.title).toBe("A Test Story");
  });

  it("updates only its own project and persists settings", async () => {
    const user = await createTestUser();
    const project = await createTestProject(user.id);

    await updateProject(user.id, project.id, {
      title: "Renamed Story",
      description: "New description",
      language: "hi",
      targetAge: null,
      aspectRatio: "9:16",
      resolution: "720p",
      status: "ARCHIVED",
    });

    const updated = await getProject(user.id, project.id);
    expect(updated).toMatchObject({
      title: "Renamed Story",
      description: "New description",
      language: "hi",
      targetAge: null,
      aspectRatio: "9:16",
      resolution: "720p",
      status: "ARCHIVED",
    });
  });

  it("duplicates a project as a fresh draft without media", async () => {
    const user = await createTestUser();
    const source = await createTestProject(user.id, "Original Story");
    await prisma.scene.create({
      data: { projectId: source.id, orderIndex: 1, title: "Scene one" },
    });
    await prisma.character.create({
      data: { projectId: source.id, name: "Turtle", description: "A tiny turtle" },
    });

    const copy = await duplicateProject(user.id, source.id);
    const duplicated = await getProject(user.id, copy.id);

    expect(duplicated?.title).toBe("Original Story (copy)");
    expect(duplicated?.status).toBe("DRAFT");
    expect(duplicated?._count).toEqual({ scenes: 0, characters: 0 });
    expect(duplicated?.id).not.toBe(source.id);
  });

  it("soft-deletes so the project is hidden but retained", async () => {
    const user = await createTestUser();
    const project = await createTestProject(user.id);

    await deleteProject(user.id, project.id);

    expect(await getProject(user.id, project.id)).toBeNull();
    expect(await listProjects(user.id)).toHaveLength(0);

    const retained = await prisma.project.findUnique({ where: { id: project.id } });
    expect(retained?.deletedAt).toBeInstanceOf(Date);
  });

  it("reports a clear not-found error for missing projects", async () => {
    const user = await createTestUser();
    await expect(deleteProject(user.id, "does-not-exist")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
