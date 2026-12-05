/**
 * Provider-independent AI interfaces. Every capability is swappable and
 * configured through environment variables — no provider SDK is imported here.
 *
 * IMPORTANT: Mock providers never produce real animation. Their results are
 * always flagged with `meta.isMock` and `meta.simulated` so the UI can label
 * them honestly.
 */

export type ProviderKind = "script" | "image" | "video" | "voice";

export type ProviderAvailability = "available" | "not_configured" | "unavailable";

export interface ProviderDescriptor {
  /** Stable id used in configuration, e.g. "mock", "gemini", "ollama". */
  id: string;
  name: string;
  kind: ProviderKind;
  isMock: boolean;
  availability: ProviderAvailability;
  /** Human-readable explanation when the provider is not usable. */
  reason?: string;
  /** Environment variables required to configure the provider. */
  requiredEnv: string[];
}

export interface GenerationMeta {
  provider: string;
  model?: string;
  isMock: boolean;
  /** True when no real media/AI output was produced. */
  simulated: boolean;
  durationMs: number;
  note?: string;
}

export interface GenerateOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  requestId?: string;
}

export interface ScriptSceneDraft {
  title: string;
  description: string;
  narration: string;
  visualPrompt: string;
  cameraDirection: string;
  animationInstruction: string;
  durationSeconds: number;
}

export interface ScriptRequest {
  prompt: string;
  language: string;
  targetAge: string;
  durationSeconds: number;
  tone?: string;
}

export interface ScriptGenerationResult {
  title: string;
  logline: string;
  scenes: ScriptSceneDraft[];
  meta: GenerationMeta;
}

export interface ImageRequest {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed?: number;
  referenceImagePaths?: string[];
}

export interface GeneratedImageDraft {
  filePath: string | null;
  /** Inline preview for mock providers; never a real generated asset. */
  previewDataUri: string | null;
  width: number;
  height: number;
  seed: number;
}

export interface ImageGenerationResult {
  images: GeneratedImageDraft[];
  meta: GenerationMeta;
}

export interface VideoRequest {
  prompt: string;
  imagePath?: string;
  durationSeconds: number;
  width: number;
  height: number;
}

export interface VideoGenerationResult {
  /** Null for mock providers: no video file is fabricated. */
  videoPath: string | null;
  durationSeconds: number;
  meta: GenerationMeta;
}

export interface VoiceRequest {
  text: string;
  voiceId: string;
  language: string;
  speed?: number;
}

export interface VoiceGenerationResult {
  /** Absolute path written by a real local engine such as Piper. */
  audioPath: string | null;
  /** Inline audio for labelled mock providers; never real speech. */
  audioDataUri?: string | null;
  mimeType?: string;
  durationSeconds: number;
  meta: GenerationMeta;
}

export interface BaseProvider {
  readonly descriptor: ProviderDescriptor;
  isAvailable(): boolean;
}

export interface ScriptProvider extends BaseProvider {
  generateScript(
    request: ScriptRequest,
    options?: GenerateOptions,
  ): Promise<ScriptGenerationResult>;
}

export interface ImageProvider extends BaseProvider {
  generateImage(
    request: ImageRequest,
    options?: GenerateOptions,
  ): Promise<ImageGenerationResult>;
}

export interface VideoProvider extends BaseProvider {
  generateVideo(
    request: VideoRequest,
    options?: GenerateOptions,
  ): Promise<VideoGenerationResult>;
}

export interface VoiceProvider extends BaseProvider {
  generateVoice(
    request: VoiceRequest,
    options?: GenerateOptions,
  ): Promise<VoiceGenerationResult>;
}
