import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Clapperboard,
  Film,
  Image as ImageIcon,
  LayoutTemplate,
  Lock,
  Mic2,
  PenLine,
  Users,
} from "lucide-react";
import {
  formatDate,
  formatDateTime,
  PROJECT_STATUS_LABELS,
  SUPPORTED_LANGUAGES,
  type ProjectStatus,
} from "@tinytots/shared";
import { requireUser } from "@/lib/auth/authorization";
import { getProject } from "@/features/projects/service";
import {
  getSelectedImageProviderDescriptor,
  getSelectedScriptProviderDescriptor,
  getSelectedVideoProviderDescriptor,
  getSelectedVoiceProviderDescriptor,
  getVideoEngineStatus,
  getVoiceCatalog,
} from "@/lib/system";
import { formatDuration } from "@tinytots/shared";
import { ProjectStatusBadge } from "@/components/projects/project-status-badge";
import { ProjectSettingsForm } from "@/features/projects/components/project-settings-form";
import { DeleteProjectButton, DuplicateProjectButton } from "@/features/projects/components/project-actions";
import { ScriptWorkspace } from "@/features/script/components/script-workspace";
import { Storyboard } from "@/features/script/components/storyboard";
import { CharacterLibrary } from "@/features/characters/components/character-library";
import { ImageStudio } from "@/features/images/components/image-studio";
import { VoiceStudio } from "@/features/audio/components/voice-studio";
import { SoundLibrary } from "@/features/audio/components/sound-library";
import { AnimationStudio } from "@/features/audio/components/animation-studio";
import { Timeline } from "@/features/timeline/components/timeline";
import { RenderStudio } from "@/features/render/components/render-studio";
import type { ScriptProviderView } from "@/features/script/components/generate-script-dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Project" };
export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const project = await getProject(user.id, id);

  if (!project) notFound();

  const language = SUPPORTED_LANGUAGES.find((item) => item.code === project.language);
  const statusLabel =
    PROJECT_STATUS_LABELS[project.status as ProjectStatus] ?? project.status;

  const scriptProvider = getSelectedScriptProviderDescriptor();
  const imageProvider = getSelectedImageProviderDescriptor();
  const voiceProvider = getSelectedVoiceProviderDescriptor();
  const videoProvider = getSelectedVideoProviderDescriptor();
  const voices = getVoiceCatalog();
  const engine = await getVideoEngineStatus();
  const ffmpeg = engine.tools.find((tool) => tool.name === "FFmpeg");
  const providerView: ScriptProviderView = scriptProvider
    ? {
        id: scriptProvider.id,
        name: scriptProvider.name,
        isMock: scriptProvider.isMock,
        availability: scriptProvider.availability,
        reason: scriptProvider.reason,
      }
    : {
        id: "unknown",
        name: "Unknown provider",
        isMock: false,
        availability: "unavailable",
        reason:
          "AI_SCRIPT_PROVIDER does not match a known provider. Use mock, gemini or ollama.",
      };

  const scenes = project.scenes;
  const imageCount = scenes.reduce((sum, scene) => sum + scene.generatedImages.length, 0);
  const voicedCount = scenes.filter((scene) => scene.voiceover).length;
  const plannedCount = scenes.filter((scene) =>
    scene.generatedVideos.some((video) => video.status === "SIMULATED"),
  ).length;
  const completedRenders = project.renderingJobs.filter(
    (job) => job.status === "COMPLETED",
  ).length;
  const activeRenders = project.renderingJobs.filter(
    (job) => job.status === "PENDING" || job.status === "PROCESSING",
  ).length;
  const totalRuntime = scenes.reduce(
    (sum, scene) => sum + (scene.durationSeconds ?? scene.voiceover?.durationSeconds ?? 0),
    0,
  );

  const pipeline = [
    {
      label: "Script",
      icon: PenLine,
      phase: "Phase 2",
      state: project.script ? "Saved" : "Empty",
      done: Boolean(project.script),
      locked: false,
    },
    {
      label: "Storyboard",
      icon: LayoutTemplate,
      phase: "Phase 2",
      state: scenes.length > 0 ? `${scenes.length} scenes` : "Empty",
      done: scenes.length > 0,
      locked: false,
    },
    {
      label: "Characters",
      icon: Users,
      phase: "Phase 3",
      state:
        project._count.characters > 0
          ? `${project._count.characters} characters`
          : "Empty",
      done: project._count.characters > 0,
      locked: false,
    },
    {
      label: "Images",
      icon: ImageIcon,
      phase: "Phase 3",
      state: imageCount > 0 ? `${imageCount} versions` : "Empty",
      done: imageCount > 0,
      locked: false,
    },
    {
      label: "Voice",
      icon: Mic2,
      phase: "Phase 4",
      state: voicedCount > 0 ? `${voicedCount} voiced` : "Empty",
      done: voicedCount > 0,
      locked: false,
    },
    {
      label: "Animation",
      icon: Clapperboard,
      phase: "Phase 4",
      state: plannedCount > 0 ? `${plannedCount} plans` : "Empty",
      done: plannedCount > 0,
      locked: false,
    },
    {
      label: "Render",
      icon: Film,
      phase: "Phase 5",
      state:
        completedRenders > 0
          ? `${completedRenders} ready`
          : activeRenders > 0
            ? `${activeRenders} active`
            : "Empty",
      done: completedRenders > 0,
      locked: false,
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <Link
          href="/dashboard/projects"
          className="inline-flex items-center gap-1.5 rounded text-[11px] font-medium text-muted hover:text-foreground"
        >
          <ArrowLeft className="size-3" aria-hidden />
          All projects
        </Link>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              {project.title}
            </h1>
            <ProjectStatusBadge status={project.status} />
          </div>
          <p className="mt-1 text-[11px] text-muted">
            Created {formatDate(project.createdAt)} · Updated {formatDateTime(project.updatedAt)}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <DuplicateProjectButton projectId={project.id} />
          <DeleteProjectButton projectId={project.id} projectTitle={project.title} />
        </div>
      </div>

      <Alert tone="info" title="Phase 5 · Render &amp; export">
        {voiceProvider === null
          ? "AI_VOICE_PROVIDER is not recognised, so narration generation will fail until it is set to mock or piper."
          : voiceProvider.isMock
            ? "Narration uses the mock provider, so every take is a labelled tone, not speech."
            : `Narration uses ${voiceProvider.name}; it is configured but not connectivity-verified here.`}{" "}
        {videoProvider?.isMock
          ? "Animation stores a labelled plan only — no video file is produced."
          : "Animation uses the configured provider interface."}{" "}
        {engine.ready
          ? `Rendering is enabled with FFmpeg${ffmpeg?.version ? ` ${ffmpeg.version}` : ""}; jobs run in the background worker.`
          : "FFmpeg is not installed here, so queued renders fail loudly until you install it and set FFMPEG_PATH."}
      </Alert>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <ProjectSettingsForm
            project={{
              id: project.id,
              title: project.title,
              description: project.description,
              language: project.language,
              targetAge: project.targetAge,
              aspectRatio: project.aspectRatio,
              resolution: project.resolution,
              status: project.status,
            }}
          />

          <ScriptWorkspace
            projectId={project.id}
            initialContent={project.script?.content ?? ""}
            source={project.script?.source ?? null}
            provider={project.script?.provider ?? null}
            scriptProvider={providerView}
            sceneCount={scenes.length}
          />

          <Storyboard
            projectId={project.id}
            scenes={scenes}
            characters={project.characters.map((character) => ({
              id: character.id,
              name: character.name,
            }))}
            isMock={project.script?.source === "AI" && project.script?.provider === "mock"}
          />

          <CharacterLibrary
            projectId={project.id}
            voices={voices.map((voice) => ({ id: voice.id, name: voice.name, isMock: voice.isMock }))}
            characters={project.characters.map((character) => ({
              id: character.id,
              name: character.name,
              description: character.description,
              appearance: character.appearance,
              voiceId: character.voiceId,
              assets: character.assets.map((asset) => ({
                id: asset.id,
                kind: asset.kind,
                mimeType: asset.mimeType,
                sizeBytes: asset.sizeBytes,
                width: asset.width,
                height: asset.height,
              })),
            }))}
          />

          <ImageStudio
            projectId={project.id}
            scenes={scenes.map((scene) => ({
              id: scene.id,
              orderIndex: scene.orderIndex,
              title: scene.title,
              description: scene.description,
              visualPrompt: scene.visualPrompt,
              characters: scene.characters,
              generatedImages: scene.generatedImages.map((image) => ({
                id: image.id,
                provider: image.provider,
                model: image.model,
                prompt: image.prompt,
                negativePrompt: image.negativePrompt,
                status: image.status,
                isSelected: image.isSelected,
                previewDataUri: image.previewDataUri,
                filePath: image.filePath,
                width: image.width,
                height: image.height,
                seed: image.seed,
                metadataJson: image.metadataJson,
              })),
            }))}
            provider={imageProvider}
          />

          <Timeline
            audioCount={project.audioAssets.length}
            scenes={scenes.map((scene) => ({
              id: scene.id,
              orderIndex: scene.orderIndex,
              title: scene.title,
              description: scene.description,
              narration: scene.narration,
              durationSeconds: scene.durationSeconds,
              characters: scene.characters,
              voiceover: scene.voiceover
                ? {
                    id: scene.voiceover.id,
                    provider: scene.voiceover.provider,
                    durationSeconds: scene.voiceover.durationSeconds,
                    mimeType: scene.voiceover.mimeType,
                  }
                : null,
              images: scene.generatedImages.map((image) => ({
                id: image.id,
                isSelected: image.isSelected,
                previewDataUri: image.previewDataUri,
                width: image.width,
                height: image.height,
              })),
              motion:
                scene.generatedVideos.find((video) => video.status === "SIMULATED") ?? null,
            }))}
          />

          <VoiceStudio
            projectId={project.id}
            voices={voices}
            provider={voiceProvider}
            scenes={scenes.map((scene) => ({
              id: scene.id,
              orderIndex: scene.orderIndex,
              title: scene.title,
              narration: scene.narration,
              durationSeconds: scene.durationSeconds,
              characters: scene.characters,
              voiceover: scene.voiceover
                ? {
                    id: scene.voiceover.id,
                    provider: scene.voiceover.provider,
                    voiceId: scene.voiceover.voiceId,
                    mimeType: scene.voiceover.mimeType,
                    durationSeconds: scene.voiceover.durationSeconds,
                    status: scene.voiceover.status,
                    text: scene.voiceover.text,
                  }
                : null,
            }))}
          />

          <SoundLibrary
            projectId={project.id}
            assets={project.audioAssets.map((asset) => ({
              id: asset.id,
              kind: asset.kind,
              name: asset.name,
              durationSeconds: asset.durationSeconds,
              source: asset.source,
              license: asset.license,
            }))}
          />

          <AnimationStudio
            projectId={project.id}
            provider={videoProvider}
            scenes={scenes.map((scene) => ({
              id: scene.id,
              orderIndex: scene.orderIndex,
              title: scene.title,
              animationInstruction: scene.animationInstruction,
              videos: scene.generatedVideos.map((video) => ({
                id: video.id,
                status: video.status,
                provider: video.provider,
                prompt: video.prompt,
                durationSeconds: video.durationSeconds,
                metadataJson: video.metadataJson,
                createdAt: video.createdAt.toISOString(),
              })),
            }))}
          />

          <RenderStudio
            projectId={project.id}
            projectResolution={project.resolution}
            engine={{
              ready: engine.ready,
              hint: engine.hint,
              ffmpegVersion: ffmpeg?.version ?? null,
            }}
            jobs={project.renderingJobs.map((job) => ({
              id: job.id,
              status: job.status,
              progress: job.progress,
              resolution: job.resolution,
              format: job.format,
              attempts: job.attempts,
              errorMessage: job.errorMessage,
              createdAt: job.createdAt.toISOString(),
              completedAt: job.completedAt?.toISOString() ?? null,
            }))}
          />
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Project facts</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-2.5 text-[12px]">
                {[
                  ["Status", statusLabel],
                  ["Language", language?.label ?? project.language],
                  ["Target age", project.targetAge ? `Ages ${project.targetAge}` : "Not set"],
                  ["Aspect ratio", project.aspectRatio],
                  ["Resolution", project.resolution],
                  ["Scenes", String(project._count.scenes)],
                  ["Characters", String(project._count.characters)],
                  ["Runtime", formatDuration(totalRuntime)],
                  ["Narration", `${voicedCount} / ${scenes.length} voiced`],
                  ["Audio tracks", String(project.audioAssets.length)],
                  ["Renders", `${completedRenders} ready`],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-3">
                    <dt className="text-muted">{label}</dt>
                    <dd className="truncate font-medium text-foreground">{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle>Pipeline</CardTitle>
                <CardDescription>Each step saves its own result.</CardDescription>
              </div>
              <Badge tone="neutral">Read-only</Badge>
            </CardHeader>
            <CardContent className="space-y-1">
              {pipeline.map((step) => (
                <div key={step.label} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5">
                  <step.icon className="size-3.5 shrink-0 text-muted" aria-hidden />
                  <span className="flex-1 text-xs text-foreground">{step.label}</span>
                  <span className="text-[10px] text-muted">{step.phase}</span>
                  {step.done ? (
                    <Badge tone="success">{step.state}</Badge>
                  ) : step.locked ? (
                    <span className="flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted">
                      <Lock className="size-2.5" aria-hidden />
                      Locked
                    </span>
                  ) : (
                    <Badge tone="outline">Empty</Badge>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Export notes</CardTitle>
              <CardDescription>What the worker does with this project.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="text-[11px] leading-relaxed text-muted">
                The worker renders each scene from its selected still, narration length and subtitle
                text, then mixes the first music track. Mock stills become colour cards. Rendering
                continues if you close this page; job status is stored in the database.
              </p>
              <Link
                href="/dashboard/renders"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
              >
                <Film className="size-3" aria-hidden />
                View all renders
              </Link>
            </CardContent>
          </Card>

          <Card className="border-danger/25">
            <CardHeader>
              <CardTitle className="text-danger">Danger zone</CardTitle>
              <CardDescription>
                Deleting hides the project from your workspace. The record is retained for
                recovery.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <DeleteProjectButton projectId={project.id} projectTitle={project.title} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
