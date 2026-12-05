import { beforeEach, describe, expect, it } from "vitest";
import type { ScriptProvider } from "@tinytots/ai-core";
import { MockScriptProvider } from "@tinytots/ai-core";
import { prisma } from "@/lib/db";
import { BillingServiceError } from "@/features/billing/service";
import { createProject } from "@/features/projects/service";
import {
  ScriptServiceError,
  addScene,
  deleteScene,
  generateScript,
  getScript,
  moveScene,
  saveScript,
  updateScene,
} from "@/features/script/service";
import { createTestProject, createTestUser, resetDatabase } from "./helpers";

const SCRIPT_INPUT = {
  prompt: "A shy star learns to shine",
  tone: "warm and playful",
  durationSeconds: 45,
};

async function createProjectFor(userId: string, title = "Script Test") {
  return createProject(userId, {
    title,
    description: undefined,
    language: "en",
    targetAge: "5-7",
    aspectRatio: "16:9",
    resolution: "1080p",
  });
}

beforeEach(async () => {
  await resetDatabase();
});

describe("script service", () => {
  it("saves manual script text, counts words and promotes a draft", async () => {
    const user = await createTestUser();
    const project = await createProjectFor(user.id);

    const saved = await saveScript(user.id, project.id, "Once upon a time there was a tiny turtle.");
    expect(saved.removed).toBe(false);
    expect(saved.wordCount).toBe(9);

    const script = await getScript(user.id, project.id);
    expect(script).toMatchObject({
      source: "MANUAL",
      provider: null,
      wordCount: 9,
    });
    expect((await prisma.project.findUnique({ where: { id: project.id } }))?.status).toBe(
      "IN_PROGRESS",
    );

    await saveScript(user.id, project.id, "A shorter edit.");
    expect((await getScript(user.id, project.id))?.wordCount).toBe(3);

    const cleared = await saveScript(user.id, project.id, "   ");
    expect(cleared.removed).toBe(true);
    expect(await getScript(user.id, project.id)).toBeNull();
  });

  it("generates a labelled script, scenes and a success usage log", async () => {
    const user = await createTestUser();
    const project = await createProjectFor(user.id);
    const provider = new MockScriptProvider();

    const result = await generateScript(
      user.id,
      project.id,
      { projectId: project.id, ...SCRIPT_INPUT },
      provider,
    );

    expect(result.meta.isMock).toBe(true);
    expect(result.meta.simulated).toBe(true);
    expect(result.sceneCount).toBeGreaterThanOrEqual(3);

    const script = await getScript(user.id, project.id);
    expect(script).toMatchObject({ source: "AI", provider: "mock" });
    expect(script?.content).toContain("Narration:");

    const scenes = await prisma.scene.findMany({
      where: { projectId: project.id },
      orderBy: { orderIndex: "asc" },
    });
    expect(scenes).toHaveLength(result.sceneCount);
    expect(scenes[0]?.orderIndex).toBe(1);
    expect(scenes[0]?.narration).toContain("Mock narration");

    const logs = await prisma.usageLog.findMany({ where: { projectId: project.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ kind: "SCRIPT", provider: "mock", status: "SUCCESS" });
  });

  it("refuses to generate past the plan's script allowance", async () => {
    const user = await createTestUser();
    const project = await createProjectFor(user.id);
    const provider = new MockScriptProvider();

    // FREE includes 20 scripts per month; exhaust the allowance.
    await prisma.usageLog.create({
      data: { userId: user.id, kind: "SCRIPT", provider: "mock", status: "SUCCESS", units: 20 },
    });

    const error = await generateScript(
      user.id,
      project.id,
      { projectId: project.id, ...SCRIPT_INPUT },
      provider,
    ).catch((e) => e);

    expect(error).toBeInstanceOf(BillingServiceError);
    expect(error.code).toBe("UPGRADE_REQUIRED");
    expect(error.message).toContain("20 scripts");

    // No script was written and no extra usage was logged.
    expect(await getScript(user.id, project.id)).toBeNull();
    expect(await prisma.usageLog.count({ where: { projectId: project.id } })).toBe(0);
  });

  it("replaces the previous script and scenes on regeneration", async () => {
    const user = await createTestUser();
    const project = await createProjectFor(user.id);
    const provider = new MockScriptProvider();

    await generateScript(user.id, project.id, { projectId: project.id, ...SCRIPT_INPUT }, provider);
    const firstScene = await prisma.scene.findFirst({ where: { projectId: project.id } });

    const second = await generateScript(
      user.id,
      project.id,
      { projectId: project.id, ...SCRIPT_INPUT, prompt: "A different story about a moon" },
      provider,
    );

    const scenes = await prisma.scene.findMany({ where: { projectId: project.id } });
    expect(scenes).toHaveLength(second.sceneCount);
    expect(scenes.some((scene) => scene.id === firstScene?.id)).toBe(false);
    expect(await prisma.usageLog.count({ where: { projectId: project.id } })).toBe(2);
  });

  it("keeps scripts and scenes isolated between users", async () => {
    const owner = await createTestUser({ email: "script-owner@example.test" });
    const stranger = await createTestUser({ email: "script-stranger@example.test" });
    const project = await createTestProject(owner.id);

    await expect(getScript(stranger.id, project.id)).rejects.toBeInstanceOf(ScriptServiceError);
    await expect(saveScript(stranger.id, project.id, "Hijacked")).rejects.toBeInstanceOf(
      ScriptServiceError,
    );

    await generateScript(
      owner.id,
      project.id,
      { projectId: project.id, ...SCRIPT_INPUT },
      new MockScriptProvider(),
    );
    const scene = await prisma.scene.findFirstOrThrow({ where: { projectId: project.id } });

    await expect(
      updateScene(stranger.id, project.id, scene.id, { title: "Hijacked" }),
    ).rejects.toBeInstanceOf(ScriptServiceError);
    await expect(deleteScene(stranger.id, project.id, scene.id)).rejects.toBeInstanceOf(
      ScriptServiceError,
    );
    await expect(moveScene(stranger.id, project.id, scene.id, "down")).rejects.toBeInstanceOf(
      ScriptServiceError,
    );

    expect((await prisma.scene.findUnique({ where: { id: scene.id } }))?.title).toBe(scene.title);
  });

  it("edits, adds, reorders and renumbers scenes", async () => {
    const user = await createTestUser();
    const project = await createProjectFor(user.id);
    await generateScript(
      user.id,
      project.id,
      { projectId: project.id, ...SCRIPT_INPUT },
      new MockScriptProvider(),
    );

    const initial = await prisma.scene.findMany({
      where: { projectId: project.id },
      orderBy: { orderIndex: "asc" },
    });
    const first = initial[0]!;

    const updated = await updateScene(user.id, project.id, first.id, {
      title: "Opening shot",
      narration: "A quiet start.",
      durationSeconds: 6,
    });
    expect(updated).toMatchObject({
      title: "Opening shot",
      narration: "A quiet start.",
      durationSeconds: 6,
    });

    const moved = await moveScene(user.id, project.id, first.id, "down");
    expect(moved.moved).toBe(true);
    const reordered = await prisma.scene.findMany({
      where: { projectId: project.id },
      orderBy: { orderIndex: "asc" },
    });
    expect(reordered[1]?.id).toBe(first.id);
    expect(reordered.map((scene) => scene.orderIndex)).toEqual(
      reordered.map((_, index) => index + 1),
    );

    const added = await addScene(user.id, project.id);
    expect(added.orderIndex).toBe(reordered.length + 1);

    await deleteScene(user.id, project.id, reordered[0]!.id);
    const remaining = await prisma.scene.findMany({
      where: { projectId: project.id },
      orderBy: { orderIndex: "asc" },
    });
    expect(remaining.map((scene) => scene.orderIndex)).toEqual(
      remaining.map((_, index) => index + 1),
    );
  });

  it("records a failed usage entry when the provider errors", async () => {
    const user = await createTestUser();
    const project = await createProjectFor(user.id);

    const failing: ScriptProvider = {
      descriptor: {
        id: "broken",
        name: "Broken provider",
        kind: "script",
        isMock: false,
        availability: "available",
        requiredEnv: [],
      },
      isAvailable: () => true,
      generateScript: async () => {
        throw new Error("Upstream exploded");
      },
    };

    await expect(
      generateScript(user.id, project.id, { projectId: project.id, ...SCRIPT_INPUT }, failing),
    ).rejects.toMatchObject({ code: "PROVIDER_FAILED" });

    const logs = await prisma.usageLog.findMany({ where: { projectId: project.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ provider: "broken", status: "FAILED" });
    expect(await getScript(user.id, project.id)).toBeNull();
  });
});
