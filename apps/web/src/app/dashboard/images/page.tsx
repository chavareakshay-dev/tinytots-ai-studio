import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FolderKanban, Image as ImageIcon } from "lucide-react";
import { formatDate } from "@tinytots/shared";
import { requireUser } from "@/lib/auth/authorization";
import { listSelectedImages } from "@/features/images/service";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Images" };
export const dynamic = "force-dynamic";

export default async function ImagesPage() {
  const user = await requireUser();
  const images = await listSelectedImages(user.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Studio</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Images
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            The selected still for each scene, across every project.
          </p>
        </div>
        <Link href="/dashboard/projects" className={buttonVariants({ intent: "secondary" })}>
          <FolderKanban className="size-4" aria-hidden />
          Open projects
        </Link>
      </div>

      {images.length === 0 ? (
        <EmptyState
          icon={ImageIcon}
          title="No selected images yet"
          description="Open a project with scenes and generate a still. Mock previews are labelled and free."
          action={
            <Link href="/dashboard/projects" className={buttonVariants({ size: "sm" })}>
              Go to projects
            </Link>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {images.map((image) => {
            const src = image.previewDataUri ?? `/api/media/image/${image.id}`;
            return (
              <Link
                key={image.id}
                href={`/dashboard/projects/${image.scene.project.id}#images`}
                className="group overflow-hidden rounded-xl border border-border bg-surface shadow-card transition-colors hover:border-border-strong"
              >
                <div className="relative aspect-video overflow-hidden bg-surface-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={`Selected image for scene ${image.scene.orderIndex}`}
                    className="size-full object-cover"
                  />
                  {image.provider === "mock" ? (
                    <span className="absolute top-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-white">
                      MOCK
                    </span>
                  ) : null}
                </div>
                <div className="space-y-1.5 p-3">
                  <p className="truncate text-[13px] font-semibold text-foreground group-hover:text-primary">
                    {image.scene.project.title}
                  </p>
                  <p className="truncate text-[11px] text-muted">
                    Scene {image.scene.orderIndex}
                    {image.scene.title ? ` · ${image.scene.title}` : ""}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={image.provider === "mock" ? "warning" : "success"}>
                      {image.provider}
                    </Badge>
                    <span className="text-[10px] text-muted">{formatDate(image.updatedAt)}</span>
                    <ArrowRight
                      className="size-3.5 text-muted transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
