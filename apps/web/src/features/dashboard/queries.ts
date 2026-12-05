import { startOfMonth } from "@tinytots/shared";
import { prisma } from "@/lib/db";
import { listProjects } from "@/features/projects/service";

export async function getDashboardData(userId: string) {
  const monthStart = startOfMonth();

  const [
    projectCount,
    recentProjects,
    usage,
    scriptCount,
    characterCount,
    imageCount,
    voiceoverCount,
    audioAssetCount,
    renderCount,
    activeRenderCount,
  ] = await Promise.all([
    prisma.project.count({ where: { userId, deletedAt: null } }),
    listProjects(userId, { limit: 4 }),
    prisma.usageLog.aggregate({
      where: { userId, createdAt: { gte: monthStart } },
      _sum: { units: true },
      _count: { _all: true },
    }),
    prisma.script.count({ where: { project: { userId, deletedAt: null } } }),
    prisma.character.count({ where: { project: { userId, deletedAt: null } } }),
    prisma.generatedImage.count({
      where: {
        status: "COMPLETED",
        scene: { project: { userId, deletedAt: null } },
      },
    }),
    prisma.voiceover.count({
      where: { scene: { project: { userId, deletedAt: null } } },
    }),
    prisma.audioAsset.count({
      where: { project: { userId, deletedAt: null } },
    }),
    prisma.renderingJob.count({
      where: { userId, status: "COMPLETED" },
    }),
    prisma.renderingJob.count({
      where: { userId, status: { in: ["PENDING", "PROCESSING"] } },
    }),
  ]);

  return {
    projectCount,
    recentProjects,
    usageUnits: usage._sum.units ?? 0,
    usageEvents: usage._count._all,
    scriptCount,
    characterCount,
    imageCount,
    voiceoverCount,
    audioAssetCount,
    renderCount,
    activeRenderCount,
  };
}
