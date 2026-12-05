import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FolderKanban, ImageIcon, Users } from "lucide-react";
import { formatDate, getInitials } from "@tinytots/shared";
import { requireUser } from "@/lib/auth/authorization";
import { listAllCharacters } from "@/features/characters/service";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Characters" };
export const dynamic = "force-dynamic";

export default async function CharactersPage() {
  const user = await requireUser();
  const characters = await listAllCharacters(user.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Studio</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Characters
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            Every reusable cast member across your projects. Edit them inside their project.
          </p>
        </div>
        <Link href="/dashboard/projects" className={buttonVariants({ intent: "secondary" })}>
          <FolderKanban className="size-4" aria-hidden />
          Open projects
        </Link>
      </div>

      {characters.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No characters yet"
          description="Open a project, generate a script, then add the cast so image prompts can stay consistent."
          action={
            <Link href="/dashboard/projects" className={buttonVariants({ size: "sm" })}>
              Go to projects
            </Link>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {characters.map((character) => {
            const cover = character.assets[0];
            return (
              <Link
                key={character.id}
                href={`/dashboard/projects/${character.project.id}#characters`}
                className="group flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-card transition-colors hover:border-border-strong"
              >
                <div className="flex items-start gap-3">
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/media/character/${cover.id}`}
                      alt={`Reference for ${character.name}`}
                      className="size-14 shrink-0 rounded-xl border border-border object-cover"
                    />
                  ) : (
                    <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-sm font-semibold text-primary">
                      {getInitials(character.name, 1)}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-foreground group-hover:text-primary">
                      {character.name}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted">
                      <FolderKanban className="size-3 shrink-0" aria-hidden />
                      {character.project.title}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted">
                      Updated {formatDate(character.updatedAt)}
                    </p>
                  </div>
                </div>

                <p className="line-clamp-2 text-[11px] leading-relaxed text-muted">
                  {character.description}
                </p>

                <div className="mt-auto flex flex-wrap items-center gap-1.5">
                  <Badge tone="neutral">
                    <ImageIcon className="size-2.5" aria-hidden />
                    {character.assets.length} reference
                    {character.assets.length === 1 ? "" : "s"}
                  </Badge>
                  <Badge tone={character._count.scenes > 0 ? "success" : "outline"}>
                    {character._count.scenes} scene{character._count.scenes === 1 ? "" : "s"}
                  </Badge>
                  <ArrowRight
                    className="ml-auto size-3.5 text-muted transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
