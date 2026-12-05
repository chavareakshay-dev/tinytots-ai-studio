"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Copy,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Search,
  SearchX,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { formatDate, getInitials, PROJECT_STATUSES, PROJECT_STATUS_LABELS } from "@tinytots/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ProjectStatusBadge } from "@/components/projects/project-status-badge";
import { cn } from "@/lib/utils";
import { duplicateProjectAction } from "../actions";
import type { ProjectSummary } from "../types";
import { CreateProjectDialog } from "./create-project-dialog";
import { DeleteProjectDialog } from "./delete-project-dialog";

type Filter = "ALL" | (typeof PROJECT_STATUSES)[number];

export function ProjectsView({
  projects,
  initialCreateOpen,
}: {
  projects: ProjectSummary[];
  initialCreateOpen: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [createOpen, setCreateOpen] = useState(initialCreateOpen);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (initialCreateOpen) setCreateOpen(true);
  }, [initialCreateOpen]);

  const counts = useMemo(() => {
    const base: Record<Filter, number> = {
      ALL: projects.length,
      DRAFT: 0,
      IN_PROGRESS: 0,
      COMPLETED: 0,
      ARCHIVED: 0,
    };
    for (const project of projects) {
      if (project.status in base) {
        base[project.status as Filter] += 1;
      }
    }
    return base;
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((project) => {
      if (filter !== "ALL" && project.status !== filter) return false;
      if (!q) return true;
      return (
        project.title.toLowerCase().includes(q) ||
        (project.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [projects, query, filter]);

  const handleDuplicate = (project: ProjectSummary) => {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", project.id);
      const result = await duplicateProjectAction(null, formData);
      if (result.ok) {
        toast({ title: "Project duplicated", description: result.message, tone: "success" });
        router.refresh();
      } else {
        toast({
          title: "Could not duplicate",
          description: result.message ?? "Please try again.",
          tone: "error",
        });
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search projects…"
              className="pl-9"
              aria-label="Search projects"
            />
          </div>

          <div
            className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-surface-muted p-1"
            role="group"
            aria-label="Filter by status"
          >
            {(["ALL", ...PROJECT_STATUSES] as Filter[]).map((value) => {
              const active = filter === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/40",
                    active
                      ? "bg-surface text-foreground shadow-sm"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  {value === "ALL" ? "All" : PROJECT_STATUS_LABELS[value]}
                  <span className={cn("text-[10px]", active ? "text-muted" : "text-muted/70")}>
                    {counts[value]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <Button onClick={() => setCreateOpen(true)} className="w-full sm:w-auto">
          <Plus className="size-4" aria-hidden />
          New project
        </Button>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={FolderPlus}
          title="Your first project starts here"
          description="Create a project to keep a script, storyboard, characters and render settings together. Nothing is generated until you ask for it."
          action={
            <Button onClick={() => setCreateOpen(true)} size="sm">
              <Plus className="size-3.5" aria-hidden />
              Create project
            </Button>
          }
          className="py-16"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No projects match"
          description="Try a different search term or status filter."
          action={
            <Button
              intent="secondary"
              size="sm"
              onClick={() => {
                setQuery("");
                setFilter("ALL");
              }}
            >
              Clear filters
            </Button>
          }
          className="py-16"
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => (
            <Card key={project.id} className="group flex flex-col transition-colors hover:border-border-strong">
              <CardContent className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-[11px] font-semibold text-primary">
                    {getInitials(project.title, 1)}
                  </span>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        intent="ghost"
                        size="icon-sm"
                        aria-label={`Actions for ${project.title}`}
                        disabled={isPending}
                      >
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem asChild>
                        <Link href={`/dashboard/projects/${project.id}`}>
                          <ArrowUpRight className="size-3.5" aria-hidden />
                          Open project
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => handleDuplicate(project)}>
                        <Copy className="size-3.5" aria-hidden />
                        Duplicate
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="danger"
                        onSelect={() => setDeleteTarget(project)}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="min-w-0">
                  <Link
                    href={`/dashboard/projects/${project.id}`}
                    className="block truncate text-[13px] font-semibold text-foreground hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    {project.title}
                  </Link>
                  <p className="mt-1 line-clamp-2 min-h-[2.25rem] text-[11px] leading-relaxed text-muted">
                    {project.description ?? "No description yet."}
                  </p>
                </div>

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <ProjectStatusBadge status={project.status} />
                    <span className="truncate text-[10px] text-muted">
                      {project.sceneCount} scenes · {project.characterCount} characters
                    </span>
                  </div>
                  <span className="shrink-0 text-[10px] text-muted">{formatDate(project.updatedAt)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between">
        <span>
          Showing {filtered.length} of {projects.length} project{projects.length === 1 ? "" : "s"}.
        </span>
        <span className="flex items-center gap-1.5">
          <Badge tone="outline">Phase 5</Badge>
          Open a project to write a script, build the cast, add voice and render an MP4.
        </span>
      </div>

      <CreateProjectDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onClosed={() => {
          if (initialCreateOpen) router.replace("/dashboard/projects");
        }}
      />

      {deleteTarget ? (
        <DeleteProjectDialog
          projectId={deleteTarget.id}
          projectTitle={deleteTarget.title}
          open={Boolean(deleteTarget)}
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null);
          }}
        />
      ) : null}

      {projects.length === 0 ? (
        <p className="text-center text-[11px] text-muted">
          Need a starting point? Read the{" "}
          <Link href="/dashboard/roadmap" className="text-accent hover:underline">
            phase roadmap
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}
