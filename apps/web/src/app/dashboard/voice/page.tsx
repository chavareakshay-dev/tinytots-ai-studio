import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, AudioLines, Mic2 } from "lucide-react";
import { formatDuration } from "@tinytots/shared";
import { requireUser } from "@/lib/auth/authorization";
import { prisma } from "@/lib/db";
import { getSelectedVoiceProviderDescriptor, getVoiceCatalog } from "@/lib/system";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Voice" };
export const dynamic = "force-dynamic";

export default async function VoicePage() {
  const user = await requireUser();
  const provider = getSelectedVoiceProviderDescriptor();
  const voices = getVoiceCatalog();

  const projects = await prisma.project.findMany({
    where: { userId: user.id, deletedAt: null },
    orderBy: { updatedAt: "desc" },
    include: {
      _count: { select: { scenes: true } },
      scenes: {
        select: {
          id: true,
          voiceover: { select: { id: true, provider: true, durationSeconds: true } },
        },
      },
    },
  });

  const rows = projects.map((project) => {
    const voiced = project.scenes.filter((scene) => scene.voiceover).length;
    const seconds = project.scenes.reduce(
      (sum, scene) => sum + (scene.voiceover?.durationSeconds ?? 0),
      0,
    );
    return { project, voiced, seconds };
  });
  const totalVoiced = rows.reduce((sum, row) => sum + row.voiced, 0);
  const totalSeconds = rows.reduce((sum, row) => sum + row.seconds, 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Studio</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          Voice
        </h1>
        <p className="mt-1 text-[13px] text-muted">
          Narration takes across every project, with the real provider state.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Provider</CardDescription>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mic2 className="size-4 text-accent" aria-hidden />
              {provider?.name ?? "Unknown provider"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge tone={provider?.isMock ? "warning" : provider ? "success" : "danger"}>
              {provider?.isMock ? "Mock tone" : provider ? "Local TTS" : "Misconfigured"}
            </Badge>
            <p className="mt-2 text-[10px] leading-relaxed text-muted">
              {provider?.isMock
                ? "Tones are labelled previews, not speech."
                : (provider?.reason ?? "Set AI_VOICE_PROVIDER to mock or piper.")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Narration takes</CardDescription>
            <CardTitle className="text-2xl">{totalVoiced}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[10px] text-muted">Saved across {projects.length} projects.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Voiced runtime</CardDescription>
            <CardTitle className="text-2xl">{formatDuration(totalSeconds)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[10px] text-muted">
              {voices.length} voice{voices.length === 1 ? "" : "s"} available for casting.
            </p>
          </CardContent>
        </Card>
      </div>

      {provider === null ? (
        <Alert tone="danger" title="AI_VOICE_PROVIDER is not recognised">
          Set it to <code>mock</code> or <code>piper</code>. Narration generation fails loudly; no
          audio is substituted silently.
        </Alert>
      ) : provider.isMock ? (
        <Alert tone="warning" title="Mock narration is a tone, not speech">
          The mock provider writes a short Wave tone so timing and playback can be tested. Every take
          is labelled in the project and timeline.
        </Alert>
      ) : provider.availability !== "available" ? (
        <Alert tone="warning" title="Piper is configured but not ready">
          {provider.reason}
        </Alert>
      ) : (
        <Alert tone="info" title="Local Piper TTS">
          {provider.reason}
        </Alert>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={AudioLines}
          title="No projects yet"
          description="Create a project, add scenes and generate a narration take."
          action={
            <Link href="/dashboard/projects?new=1" className={buttonVariants({ size: "sm" })}>
              New project
            </Link>
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map(({ project, voiced, seconds }) => {
            const total = project._count.scenes;
            return (
              <Card key={project.id}>
                <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base">{project.title}</CardTitle>
                    <CardDescription>
                      {voiced} / {total} scene{total === 1 ? "" : "s"} voiced ·{" "}
                      {formatDuration(seconds)}
                    </CardDescription>
                  </div>
                  <Badge tone={voiced > 0 ? "success" : "outline"}>
                    {voiced > 0 ? "Voiced" : "Empty"}
                  </Badge>
                </CardHeader>
                <CardContent className="flex items-center justify-between gap-3">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${total > 0 ? (voiced / total) * 100 : 0}%` }}
                    />
                  </div>
                  <Link
                    href={`/dashboard/projects/${project.id}#voice`}
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                  >
                    Open voice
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
