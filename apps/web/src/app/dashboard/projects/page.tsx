import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/authorization";
import { listProjects } from "@/features/projects/service";
import { ProjectsView } from "@/features/projects/components/projects-view";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const user = await requireUser();
  const [projects, params] = await Promise.all([listProjects(user.id), searchParams]);

  const summaries = projects.map((project) => ({
    id: project.id,
    title: project.title,
    description: project.description,
    status: project.status,
    language: project.language,
    targetAge: project.targetAge,
    updatedAt: project.updatedAt,
    sceneCount: project._count.scenes,
    characterCount: project._count.characters,
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Workspace</p>
          <h1 className="mt-1 flex items-center gap-2 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Projects
            <Badge tone="neutral" size="md">
              {projects.length}
            </Badge>
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            Private to your account. Create, duplicate and organise your stories here.
          </p>
        </div>
      </div>

      <ProjectsView projects={summaries} initialCreateOpen={params.new === "1"} />
    </div>
  );
}
