import type {
  ImageProvider,
  ProviderAvailability,
  ProviderDescriptor,
  ScriptProvider,
  VideoProvider,
  VoiceProvider,
} from "./types";
import { ProviderUnavailableError } from "./errors";
import { MockScriptProvider } from "./mock/script";
import { MockImageProvider } from "./mock/image";
import { MockVideoProvider } from "./mock/video";
import { MockVoiceProvider } from "./mock/voice";
import { GeminiScriptProvider } from "./providers/gemini";
import { OllamaScriptProvider } from "./providers/ollama";
import { ComfyUIImageProvider, parseComfyWorkflow } from "./providers/comfyui";
import { parsePiperVoices, PiperVoiceProvider } from "./providers/piper";

export interface ProviderRegistryConfig {
  selection: {
    script: string;
    image: string;
    video: string;
    voice: string;
  };
  timeoutMs: number;
  geminiApiKey?: string;
  geminiModel?: string;
  ollamaBaseUrl?: string;
  ollamaModel?: string;
  comfyuiBaseUrl?: string;
  comfyuiWorkflowJson?: string;
  piperBinaryPath?: string;
  piperVoiceModel?: string;
  piperVoicesJson?: string;
  piperTimeoutMs?: number;
}

export const DEFAULT_PROVIDER_CONFIG: ProviderRegistryConfig = {
  selection: {
    script: "mock",
    image: "mock",
    video: "mock",
    voice: "mock",
  },
  timeoutMs: 60_000,
};

function availability(configured: boolean, ready: boolean): ProviderAvailability {
  if (ready) return "available";
  return configured ? "unavailable" : "not_configured";
}

/**
 * Lists every provider the studio knows about, including ones that are not
 * implemented yet. Status is derived from configuration only — no network
 * calls are made while rendering a page.
 */
export function describeProviders(config: ProviderRegistryConfig): ProviderDescriptor[] {
  const geminiConfigured = Boolean(config.geminiApiKey);
  const ollamaConfigured = Boolean(config.ollamaBaseUrl);
  const comfyConfigured = Boolean(config.comfyuiBaseUrl);
  const comfyWorkflow = parseComfyWorkflow(config.comfyuiWorkflowJson);
  const piperConfigured = Boolean(config.piperBinaryPath);
  const piperVoices = parsePiperVoices(config.piperVoicesJson, config.piperVoiceModel);
  const piperReady = piperConfigured && Object.keys(piperVoices.voiceModels).length > 0;

  return [
    new MockScriptProvider().descriptor,
    new MockImageProvider().descriptor,
    new MockVideoProvider().descriptor,
    new MockVoiceProvider().descriptor,
    {
      id: "gemini",
      name: "Google Gemini",
      kind: "script",
      isMock: false,
      availability: availability(geminiConfigured, geminiConfigured),
      reason: geminiConfigured
        ? "Configured. Script generation sends your story idea to the Google Gemini API."
        : "Set GEMINI_API_KEY to generate scripts with Gemini.",
      requiredEnv: ["GEMINI_API_KEY"],
    },
    {
      id: "ollama",
      name: "Ollama (local LLM)",
      kind: "script",
      isMock: false,
      availability: availability(ollamaConfigured, ollamaConfigured),
      reason: ollamaConfigured
        ? `Configured at ${config.ollamaBaseUrl}. Script generation calls your local Ollama server.`
        : "Set OLLAMA_BASE_URL (for example http://localhost:11434) to use a local model.",
      requiredEnv: ["OLLAMA_BASE_URL"],
    },
    {
      id: "comfyui",
      name: "ComfyUI (local images)",
      kind: "image",
      isMock: false,
      availability: availability(comfyConfigured && Boolean(comfyWorkflow), Boolean(comfyConfigured && comfyWorkflow)),
      reason: !comfyConfigured
        ? "Set COMFYUI_BASE_URL to use a local Stable Diffusion workflow."
        : !config.comfyuiWorkflowJson?.trim()
          ? "Set COMFYUI_WORKFLOW_JSON to a workflow exported in API format."
          : !comfyWorkflow
            ? "COMFYUI_WORKFLOW_JSON is not valid JSON. Export the workflow in API format."
            : "Configured. Prompts are sent to your local ComfyUI server; a running GPU workflow is required.",
      requiredEnv: ["COMFYUI_BASE_URL", "COMFYUI_WORKFLOW_JSON"],
    },
    {
      id: "piper",
      name: "Piper (local TTS)",
      kind: "voice",
      isMock: false,
      availability: availability(piperConfigured || Boolean(config.piperVoiceModel), piperReady),
      reason: !piperConfigured
        ? "Set PIPER_BINARY_PATH to synthesise narration locally."
        : Object.keys(piperVoices.voiceModels).length === 0
          ? "Set PIPER_VOICE_MODEL or PIPER_VOICES so Piper knows which voice model to use."
          : `Configured with ${Object.keys(piperVoices.voiceModels).length} voice model${Object.keys(piperVoices.voiceModels).length === 1 ? "" : "s"}. Synthesis runs on your machine and is not connectivity-verified here.`,
      requiredEnv: ["PIPER_BINARY_PATH", "PIPER_VOICE_MODEL"],
    },
  ];
}

/**
 * Provider registry. Script providers can be mock, Gemini or Ollama; image
 * providers can be mock or ComfyUI; voice providers can be mock or local Piper.
 * Video/animation remains mock-only. Selecting an unconfigured or unimplemented
 * provider fails loudly — there is no silent fallback to mock output.
 */
export class ProviderRegistry {
  readonly statuses: ProviderDescriptor[];
  private readonly config: ProviderRegistryConfig;
  private readonly videoProvider = new MockVideoProvider();
  private scriptProvider: ScriptProvider | null = null;
  private scriptProviderError: Error | null = null;
  private imageProvider: ImageProvider | null = null;
  private imageProviderError: Error | null = null;
  private voiceProvider: VoiceProvider | null = null;
  private voiceProviderError: Error | null = null;

  constructor(config: ProviderRegistryConfig = DEFAULT_PROVIDER_CONFIG) {
    this.config = config;
    this.statuses = describeProviders(config);
  }

  private unavailableReason(id: string, kind: ProviderDescriptor["kind"]): string {
    return (
      this.statuses.find((item) => item.kind === kind && item.id === id)?.reason ??
      `Provider "${id}" is not implemented yet.`
    );
  }

  private createScriptProvider(id: string): ScriptProvider {
    switch (id) {
      case "mock":
        return new MockScriptProvider();
      case "gemini":
        if (!this.config.geminiApiKey) {
          throw new ProviderUnavailableError(this.unavailableReason("gemini", "script"), "gemini");
        }
        return new GeminiScriptProvider({
          apiKey: this.config.geminiApiKey,
          model: this.config.geminiModel,
          timeoutMs: this.config.timeoutMs,
        });
      case "ollama":
        if (!this.config.ollamaBaseUrl) {
          throw new ProviderUnavailableError(this.unavailableReason("ollama", "script"), "ollama");
        }
        return new OllamaScriptProvider({
          baseUrl: this.config.ollamaBaseUrl,
          model: this.config.ollamaModel,
          timeoutMs: this.config.timeoutMs,
        });
      default:
        throw new ProviderUnavailableError(
          `Unknown script provider "${id}". Set AI_SCRIPT_PROVIDER to mock, gemini or ollama.`,
          id,
        );
    }
  }

  private assertMock(selection: string, kind: ProviderDescriptor["kind"]): void {
    if (selection !== "mock") {
      throw new ProviderUnavailableError(
        this.unavailableReason(selection, kind),
        selection,
      );
    }
  }

  getScriptProvider(): ScriptProvider {
    if (this.scriptProvider) return this.scriptProvider;
    if (this.scriptProviderError) throw this.scriptProviderError;

    try {
      this.scriptProvider = this.createScriptProvider(this.config.selection.script);
      return this.scriptProvider;
    } catch (error) {
      this.scriptProviderError =
        error instanceof Error ? error : new Error("The script provider could not be created.");
      throw this.scriptProviderError;
    }
  }

  getImageProvider(): ImageProvider {
    if (this.imageProvider) return this.imageProvider;
    if (this.imageProviderError) throw this.imageProviderError;

    try {
      this.imageProvider = this.createImageProvider(this.config.selection.image);
      return this.imageProvider;
    } catch (error) {
      this.imageProviderError =
        error instanceof Error ? error : new Error("The image provider could not be created.");
      throw this.imageProviderError;
    }
  }

  private createImageProvider(id: string): ImageProvider {
    switch (id) {
      case "mock":
        return new MockImageProvider();
      case "comfyui": {
        if (!this.config.comfyuiBaseUrl) {
          throw new ProviderUnavailableError(this.unavailableReason("comfyui", "image"), "comfyui");
        }
        if (!this.config.comfyuiWorkflowJson?.trim()) {
          throw new ProviderUnavailableError(
            "COMFYUI_WORKFLOW_JSON is required when AI_IMAGE_PROVIDER=comfyui.",
            "comfyui",
          );
        }
        return new ComfyUIImageProvider({
          baseUrl: this.config.comfyuiBaseUrl,
          workflowJson: this.config.comfyuiWorkflowJson,
          timeoutMs: this.config.timeoutMs,
        });
      }
      default:
        throw new ProviderUnavailableError(
          `Unknown image provider "${id}". Set AI_IMAGE_PROVIDER to mock or comfyui.`,
          id,
        );
    }
  }

  getVideoProvider(): VideoProvider {
    this.assertMock(this.config.selection.video, "video");
    return this.videoProvider;
  }

  getVoiceProvider(): VoiceProvider {
    if (this.voiceProvider) return this.voiceProvider;
    if (this.voiceProviderError) throw this.voiceProviderError;

    try {
      this.voiceProvider = this.createVoiceProvider(this.config.selection.voice);
      return this.voiceProvider;
    } catch (error) {
      this.voiceProviderError =
        error instanceof Error ? error : new Error("The voice provider could not be created.");
      throw this.voiceProviderError;
    }
  }

  private createVoiceProvider(id: string): VoiceProvider {
    if (id === "mock") return new MockVoiceProvider();

    if (id === "piper") {
      if (!this.config.piperBinaryPath) {
        throw new ProviderUnavailableError(
          "Set PIPER_BINARY_PATH when AI_VOICE_PROVIDER=piper.",
          "piper",
        );
      }
      const voices = parsePiperVoices(this.config.piperVoicesJson, this.config.piperVoiceModel);
      if (Object.keys(voices.voiceModels).length === 0) {
        throw new ProviderUnavailableError(
          "Set PIPER_VOICE_MODEL or PIPER_VOICES when AI_VOICE_PROVIDER=piper.",
          "piper",
        );
      }
      return new PiperVoiceProvider({
        binaryPath: this.config.piperBinaryPath,
        voiceModels: voices.voiceModels,
        defaultVoiceId: voices.defaultVoiceId,
        timeoutMs: this.config.piperTimeoutMs ?? this.config.timeoutMs,
      });
    }

    throw new ProviderUnavailableError(
      `Unknown voice provider "${id}". Set AI_VOICE_PROVIDER to mock or piper.`,
      id,
    );
  }
}

export function createProviderRegistry(
  config: ProviderRegistryConfig = DEFAULT_PROVIDER_CONFIG,
): ProviderRegistry {
  return new ProviderRegistry(config);
}
