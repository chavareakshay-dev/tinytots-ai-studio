import {
  createProviderRegistry,
  parsePiperVoices,
  type ImageProvider,
  type ProviderDescriptor,
  type ScriptProvider,
  type VoiceProvider,
  type VoiceGenerationResult,
  type VoiceRequest,
  type VideoProvider,
} from "@tinytots/ai-core";
import { MOCK_VOICE_PRESETS, type VoicePreset } from "@tinytots/shared";
import { probeVideoEngine, type VideoEngineStatus } from "@tinytots/video-engine";
import { getEnv } from "@/lib/env";

/**
 * A registry built from server-only environment configuration. Construction
 * never performs network calls; status is derived from configuration alone.
 */
function buildRegistry() {
  const env = getEnv();
  return createProviderRegistry({
    selection: {
      script: env.AI_SCRIPT_PROVIDER,
      image: env.AI_IMAGE_PROVIDER,
      video: env.AI_VIDEO_PROVIDER,
      voice: env.AI_VOICE_PROVIDER,
    },
    timeoutMs: env.AI_PROVIDER_TIMEOUT_MS,
    geminiApiKey: env.GEMINI_API_KEY || undefined,
    geminiModel: env.GEMINI_MODEL,
    ollamaBaseUrl: env.OLLAMA_BASE_URL || undefined,
    ollamaModel: env.OLLAMA_MODEL,
    comfyuiBaseUrl: env.COMFYUI_BASE_URL || undefined,
    comfyuiWorkflowJson: env.COMFYUI_WORKFLOW_JSON || undefined,
    piperBinaryPath: env.PIPER_BINARY_PATH || undefined,
    piperVoiceModel: env.PIPER_VOICE_MODEL || undefined,
    piperVoicesJson: env.PIPER_VOICES || undefined,
  });
}

/** Provider status is derived from configuration; no network calls are made. */
export function getProviderStatuses(): ProviderDescriptor[] {
  return buildRegistry().statuses;
}

/**
 * The script provider selected by AI_SCRIPT_PROVIDER. Throws a typed
 * ProviderUnavailableError when the selection is not configured, so a server
 * action can report the real reason instead of silently using a mock.
 */
export function getScriptProvider(): ScriptProvider {
  return buildRegistry().getScriptProvider();
}

/** Descriptor for the configured script provider, or null for an unknown id. */
export function getSelectedScriptProviderDescriptor(): ProviderDescriptor | null {
  const env = getEnv();
  return (
    getProviderStatuses().find(
      (provider) => provider.kind === "script" && provider.id === env.AI_SCRIPT_PROVIDER,
    ) ?? null
  );
}

/**
 * The image provider selected by AI_IMAGE_PROVIDER. The default mock provider
 * is always available; ComfyUI requires both a base URL and a workflow.
 */
export function getImageProvider(): ImageProvider {
  return buildRegistry().getImageProvider();
}

/** Descriptor for the configured image provider, or null for an unknown id. */
export function getSelectedImageProviderDescriptor(): ProviderDescriptor | null {
  const env = getEnv();
  return (
    getProviderStatuses().find(
      (provider) => provider.kind === "image" && provider.id === env.AI_IMAGE_PROVIDER,
    ) ?? null
  );
}

/** Voice provider selected by AI_VOICE_PROVIDER. */
export function getVoiceProvider(): VoiceProvider {
  return buildRegistry().getVoiceProvider();
}

/** Video/animation provider interface. Only the mock provider is registered. */
export function getVideoProvider(): VideoProvider {
  return buildRegistry().getVideoProvider();
}

/** Descriptor for the configured voice provider, or null for an unknown id. */
export function getSelectedVoiceProviderDescriptor(): ProviderDescriptor | null {
  const env = getEnv();
  return (
    getProviderStatuses().find(
      (provider) => provider.kind === "voice" && provider.id === env.AI_VOICE_PROVIDER,
    ) ?? null
  );
}

/**
 * Voices that can be assigned to characters. Mock presets never produce speech;
 * Piper voices are listed only when their model paths are configured.
 */
export function getVoiceCatalog(): VoicePreset[] {
  const env = getEnv();

  if (env.AI_VOICE_PROVIDER === "mock") return MOCK_VOICE_PRESETS;

  if (env.AI_VOICE_PROVIDER === "piper") {
    const parsed = parsePiperVoices(env.PIPER_VOICES, env.PIPER_VOICE_MODEL);
    return Object.keys(parsed.voiceModels).map((id) => ({
      id,
      name: id
        .replace(/^piper-/, "")
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" "),
      provider: "piper",
      isMock: false,
      description: "Local Piper voice model. Synthesis has not been connectivity-verified here.",
    }));
  }

  return [];
}

/** Video/animation provider descriptor. The mock interface produces no file. */
export function getSelectedVideoProviderDescriptor(): ProviderDescriptor | null {
  const env = getEnv();
  return (
    getProviderStatuses().find(
      (provider) => provider.kind === "video" && provider.id === env.AI_VIDEO_PROVIDER,
    ) ?? null
  );
}

/** Typed helper so services do not import provider classes directly. */
export type { VoiceGenerationResult, VoiceRequest, VideoProvider };

let engineCache: { at: number; value: VideoEngineStatus } | null = null;
const ENGINE_CACHE_MS = 60_000;

/**
 * Probing FFmpeg spawns processes, so the result is cached for a minute.
 * The UI reports the real state — it never claims rendering works when the
 * binaries are missing.
 */
export async function getVideoEngineStatus(force = false): Promise<VideoEngineStatus> {
  const now = Date.now();
  if (!force && engineCache && now - engineCache.at < ENGINE_CACHE_MS) {
    return engineCache.value;
  }

  const env = getEnv();
  const value = await probeVideoEngine({
    ffmpegPath: env.FFMPEG_PATH,
    ffprobePath: env.FFPROBE_PATH,
  });
  engineCache = { at: now, value };
  return value;
}

export interface SystemSnapshot {
  databaseProvider: string;
  storageConfigured: boolean;
  nodeVersion: string;
  appVersion: string;
}

export function getSystemSnapshot(): SystemSnapshot {
  return {
    databaseProvider: "SQLite (local) — PostgreSQL-ready schema",
    storageConfigured: Boolean(getEnv().STORAGE_DIR),
    nodeVersion: process.version,
    appVersion: "1.0.0",
  };
}
