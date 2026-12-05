import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clapperboard, Film } from "lucide-react";
import { formatDuration } from "@tinytots/shared";
import { requireUser } from "@/lib/auth/authorization";
import { prisma } from "@/lib/db";
import { getSelectedVideoProviderDescriptor } from "@/lib/system";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Timeline" };
export const dynamic = "force-dynamic";

export default async function EditorPage() {
  const user = await requireUser();
  const provider = getSelectedVideoProviderDescriptor();

  const projects = await prisma.project.findMany({
    where: { userId: user.id, deletedAt: null },
    orderBy: { updatedAt: "desc" },
    include: {
      audioAssets: { select: { id: true } },
      scenes: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          durationSeconds: true,
          voiceover: { select: { id: true, durationSeconds: true } },
          generatedImages: { where: { isSelected: true }, select: { id: true } },
          generatedVideos: { where: { status: "SIMULATED" }, select: { id: true } },
        },
      },
    },
  });

  const rows = projects.map((project) => {
    const seconds = project.scenes.reduce(
      (sum, scene) => sum + (scene.durationSeconds ?? scene.voiceover?.durationSeconds ?? 0),
      0,
    );
    return {
      project,
      seconds,
      stills: project.scenes.filter((scene) => scene.generatedImages.length > 0).length,
      voiced: project.scenes.filter((scene) => scene.voiceover).length,
      planned: project.scenes.filter((scene) => scene.generatedVideos.length > 0).length,
    };
  });

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Studio</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          Timeline
        </h1>
        <p className="mt-1 text-[13px] text-muted">
          Read-only assembly overview for every project. Rendering runs in the background worker.
        </p>
      </div>

      <Alert tone="info" title="Preview here, render on the server">
        This page summarises timing, stills, narration and motion plans. Queue an MP4 from a project;
        the worker stitches scenes with FFmpeg and keeps running after you close the browser.
      </Alert>

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={provider?.isMock ? "warning" : provider ? "success" : "danger"}>
          <Clapperboard className="size-3" aria-hidden />
          {provider ? (provider.isMock ? "Mock animation interface" : provider.name) : "Unknown provider"}
        </Badge>
        <Badge tone="outline">
          <Film className="size-3" aria-hidden /> {rows.length} project
          {rows.length === 1 ? "" : "s"}
        </Badge>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Film}
          title="No projects to assemble"
          description="Create a project with a storyboard first."
          action={
            <Link href="/dashboard/projects?new=1" className={buttonVariants({ size: "sm" })}>
              New project
            </Link>
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map(({ project, seconds, stills, voiced, planned }) => {
            const total = project.scenes.length;
            return (
              <Card key={project.id}>
                <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base">{project.title}</CardTitle>
                    <CardDescription>
                      {total} scene{total === 1 ? "" : "s"} · {formatDuration(seconds)} ·{" "}
                      {project.audioAssets.length} track
                      {project.audioAssets.length === 1 ? "" : "s"}
                    </CardDescription>
                  </div>
                  <Badge tone={total > 0 ? "success" : "outline"}>
                    {total > 0 ? "Storyboard" : "Empty"}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                    {project.scenes.map((scene, index) => {
                      const sceneSeconds =
                        scene.durationSeconds ?? scene.voiceover?.durationSeconds ?? 0;
                      return (
                        <span
                          key={scene.id}
                          className={index % 2 === 0 ? "bg-primary/55" : "bg-accent/45"}
                          style={{
                            width: `${seconds > 0 ? Math.max(2, (sceneSeconds / seconds) * 100) : 100 / Math.max(1, total)}%`,
                          }}
                        />
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={stills === total && total > 0 ? "success" : "outline"}>
                      {stills}/{total} stills
                    </Badge>
                    <Badge tone={voiced === total && total > 0 ? "success" : "outline"}>
                      {voiced}/{total} voiced
                    </Badge>
                    <Badge tone={planned > 0 ? "warning" : "outline"}>{planned} motion plans</Badge>
                  </div>
                  <Link
                    href={`/dashboard/projects/${project.id}#timeline`}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                  >
                    Open timeline
                    <ArrowRight className="size-3" aria-hidden />
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
