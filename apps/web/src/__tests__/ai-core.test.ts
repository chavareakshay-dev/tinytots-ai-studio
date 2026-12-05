import { describe, expect, it } from "vitest";
import { writeFile } from "node:fs/promises";
import {
  DEFAULT_PROVIDER_CONFIG,
  ComfyUIImageProvider,
  GeminiScriptProvider,
  MockImageProvider,
  MockScriptProvider,
  MockVideoProvider,
  MockVoiceProvider,
  OllamaScriptProvider,
  PiperVoiceProvider,
  ProviderError,
  ProviderUnavailableError,
  applyWorkflowTokens,
  createProviderRegistry,
  describeProviders,
  encodeWav,
  normalizeScriptPayload,
  parseComfyWorkflow,
  parseJsonObject,
  parsePiperVoices,
  synthesizeLibraryTrack,
  wavDurationSeconds,
} from "@tinytots/ai-core";

describe("mock providers", () => {
  it("labels every script result as simulated and mock", async () => {
    const provider = new MockScriptProvider();
    const result = await provider.generateScript({
      prompt: "A shy star learns to shine",
      language: "en",
      targetAge: "5-7",
      durationSeconds: 48,
    });

    expect(result.scenes.length).toBeGreaterThanOrEqual(3);
    expect(result.scenes.length).toBeLessThanOrEqual(12);
    expect(result.meta.isMock).toBe(true);
    expect(result.meta.simulated).toBe(true);
    expect(result.meta.note).toMatch(/no language model/i);
    expect(result.scenes[0]?.visualPrompt).toContain("no text");
  });

  it("is deterministic for the same request", async () => {
    const provider = new MockScriptProvider();
    const request = {
      prompt: "A tiny turtle finds a map",
      language: "en",
      targetAge: "2-4",
      durationSeconds: 30,
    };
    const [first, second] = await Promise.all([
      provider.generateScript(request),
      provider.generateScript(request),
    ]);

    const strip = (value: typeof first) => ({
      ...value,
      meta: { ...value.meta, durationMs: 0 },
    });
    expect(strip(first)).toEqual(strip(second));
  });

  it("never fabricates image or video files", async () => {
    const images = await new MockImageProvider().generateImage({
      prompt: "A paper boat",
      width: 320,
      height: 180,
    });
    expect(images.meta.isMock).toBe(true);
    expect(images.images).toHaveLength(2);
    expect(images.images[0]?.filePath).toBeNull();
    expect(images.images[0]?.previewDataUri).toMatch(/^data:image\/svg\+xml/);
    expect(decodeURIComponent(images.images[0]!.previewDataUri!)).toContain("MOCK PREVIEW");

    const video = await new MockVideoProvider().generateVideo({
      prompt: "A paper boat",
      durationSeconds: 5,
      width: 320,
      height: 180,
    });
    expect(video.videoPath).toBeNull();
    expect(video.meta.simulated).toBe(true);

    const voice = await new MockVoiceProvider().generateVoice({
      text: "Once upon a time there was a tiny turtle.",
      voiceId: "mock-narrator",
      language: "en",
    });
    expect(voice.audioPath).toBeNull();
    expect(voice.durationSeconds).toBeGreaterThan(0);
    expect(voice.audioDataUri).toMatch(/^data:audio\/wav;base64,/);
    expect(voice.mimeType).toBe("audio/wav");
    expect(voice.meta.note).toMatch(/not speech/i);

    const bytes = Buffer.from(voice.audioDataUri!.split(",")[1] ?? "", "base64");
    expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wavDurationSeconds(bytes)).toBeCloseTo(voice.durationSeconds, 1);
  });
});

describe("provider registry", () => {
  it("exposes four available mocks and lists real providers as not configured", () => {
    const descriptors = describeProviders(DEFAULT_PROVIDER_CONFIG);
    const mocks = descriptors.filter((descriptor) => descriptor.isMock);

    expect(mocks).toHaveLength(4);
    expect(mocks.every((descriptor) => descriptor.availability === "available")).toBe(true);

    const gemini = descriptors.find((descriptor) => descriptor.id === "gemini");
    expect(gemini).toMatchObject({ availability: "not_configured", isMock: false });
    expect(gemini?.requiredEnv).toContain("GEMINI_API_KEY");
  });

  it("returns mock providers when selected", () => {
    const registry = createProviderRegistry();
    expect(registry.getScriptProvider().descriptor.isMock).toBe(true);
    expect(registry.getImageProvider().descriptor.kind).toBe("image");
  });

  it("fails loudly instead of silently returning mocks for an unconfigured provider", () => {
    const registry = createProviderRegistry({
      ...DEFAULT_PROVIDER_CONFIG,
      selection: { ...DEFAULT_PROVIDER_CONFIG.selection, script: "gemini" },
    });

    expect(() => registry.getScriptProvider()).toThrow(ProviderUnavailableError);
    expect(() => registry.getScriptProvider()).toThrow(/GEMINI_API_KEY/);
  });

  it("builds the Gemini connector only when a key is configured", () => {
    const registry = createProviderRegistry({
      ...DEFAULT_PROVIDER_CONFIG,
      selection: { ...DEFAULT_PROVIDER_CONFIG.selection, script: "gemini" },
      geminiApiKey: "test-key",
    });

    const provider = registry.getScriptProvider();
    expect(provider).toBeInstanceOf(GeminiScriptProvider);
    expect(provider.descriptor).toMatchObject({
      id: "gemini",
      isMock: false,
      availability: "available",
    });
  });

  it("builds the Ollama connector only when a base URL is configured", () => {
    const missing = createProviderRegistry({
      ...DEFAULT_PROVIDER_CONFIG,
      selection: { ...DEFAULT_PROVIDER_CONFIG.selection, script: "ollama" },
    });
    expect(() => missing.getScriptProvider()).toThrow(/OLLAMA_BASE_URL/);

    const registry = createProviderRegistry({
      ...DEFAULT_PROVIDER_CONFIG,
      selection: { ...DEFAULT_PROVIDER_CONFIG.selection, script: "ollama" },
      ollamaBaseUrl: "http://localhost:11434",
    });

    const provider = registry.getScriptProvider();
    expect(provider).toBeInstanceOf(OllamaScriptProvider);
    expect(provider.descriptor).toMatchObject({
      id: "ollama",
      isMock: false,
      availability: "available",
    });
  });

  it("rejects unknown provider ids with a clear message", () => {
    const registry = createProviderRegistry({
      ...DEFAULT_PROVIDER_CONFIG,
      selection: { ...DEFAULT_PROVIDER_CONFIG.selection, script: "not-a-provider" },
    });

    expect(() => registry.getScriptProvider()).toThrow(/Unknown script provider/);
  });
});

describe("script payload normalisation", () => {
  const request = {
    prompt: "A shy star learns to shine",
    language: "en",
    targetAge: "5-7",
    durationSeconds: 45,
  };

  it("accepts JSON wrapped in a Markdown fence", () => {
    const parsed = parseJsonObject(
      '```json\n{"title":"A Star","logline":"Shine","scenes":[]}\n```',
      "test",
    );
    expect(parsed.title).toBe("A Star");
  });

  it("normalises scenes and clamps durations", () => {
    const result = normalizeScriptPayload(
      {
        title: "A Star",
        logline: "A shy star learns to shine.",
        scenes: [
          {
            title: "Night sky",
            description: "A small star blinks awake.",
            narration: "Once there was a shy little star.",
            durationSeconds: 120,
          },
        ],
      },
      request,
      "test",
    );

    expect(result.scenes).toHaveLength(1);
    expect(result.scenes[0]?.durationSeconds).toBe(60);
    expect(result.scenes[0]?.visualPrompt).toContain("no text");
    expect(result.scenes[0]?.cameraDirection).toBeTruthy();
  });

  it("rejects an empty scene list instead of reporting success", () => {
    expect(() =>
      normalizeScriptPayload({ title: "Empty", logline: "", scenes: [] }, request, "test"),
    ).toThrow(ProviderError);
  });

  it("reports an unavailable Gemini provider without making a request", async () => {
    const provider = new GeminiScriptProvider({ apiKey: "" });
    expect(provider.isAvailable()).toBe(false);
    await expect(provider.generateScript(request)).rejects.toBeInstanceOf(
      ProviderUnavailableError,
    );
  });
});

describe("ComfyUI image connector", () => {
  const workflow = JSON.stringify({
    3: {
      class_type: "KSampler",
      inputs: {
        seed: "{{SEED}}",
        positive: "{{PROMPT}}",
        negative: "{{NEGATIVE_PROMPT}}",
        width: "{{WIDTH}}",
        height: "{{HEIGHT}}",
      },
    },
  });

  it("replaces tokens inside nested workflow values", () => {
    const parsed = parseComfyWorkflow(workflow);
    expect(parsed).not.toBeNull();

    const applied = applyWorkflowTokens(parsed, {
      "{{SEED}}": 42,
      "{{PROMPT}}": "A fox",
      "{{NEGATIVE_PROMPT}}": "text",
      "{{WIDTH}}": 640,
      "{{HEIGHT}}": 360,
    }) as Record<string, { inputs: Record<string, unknown> }>;

    expect(applied["3"]?.inputs).toEqual({
      seed: "42",
      positive: "A fox",
      negative: "text",
      width: "640",
      height: "360",
    });
  });

  it("rejects invalid workflow JSON", () => {
    expect(parseComfyWorkflow("{not json")).toBeNull();
    expect(parseComfyWorkflow("[]")).toBeNull();
    expect(parseComfyWorkflow("")).toBeNull();
  });

  it("is listed as not configured by default", () => {
    const descriptor = describeProviders(DEFAULT_PROVIDER_CONFIG).find(
      (item) => item.id === "comfyui",
    );
    expect(descriptor).toMatchObject({ availability: "not_configured", isMock: false });
    expect(descriptor?.requiredEnv).toContain("COMFYUI_WORKFLOW_JSON");
  });

  it("requires both a base URL and a workflow before selection", () => {
    const missingWorkflow = createProviderRegistry({
      ...DEFAULT_PROVIDER_CONFIG,
      selection: { ...DEFAULT_PROVIDER_CONFIG.selection, image: "comfyui" },
      comfyuiBaseUrl: "http://127.0.0.1:8188",
    });
    expect(() => missingWorkflow.getImageProvider()).toThrow(/COMFYUI_WORKFLOW_JSON/);

    const registry = createProviderRegistry({
      ...DEFAULT_PROVIDER_CONFIG,
      selection: { ...DEFAULT_PROVIDER_CONFIG.selection, image: "comfyui" },
      comfyuiBaseUrl: "http://127.0.0.1:8188",
      comfyuiWorkflowJson: workflow,
    });
    const provider = registry.getImageProvider();
    expect(provider).toBeInstanceOf(ComfyUIImageProvider);
    expect(provider.descriptor).toMatchObject({
      id: "comfyui",
      isMock: false,
      availability: "available",
    });
  });

  it("fails clearly when used without configuration", async () => {
    const provider = new ComfyUIImageProvider({ baseUrl: "", workflowJson: "" });
    expect(provider.isAvailable()).toBe(false);
    await expect(
      provider.generateImage({ prompt: "A fox", width: 320, height: 180 }),
    ).rejects.toBeInstanceOf(ProviderUnavailableError);
  });
});

describe("local audio synthesis", () => {
  it("encodes and reads back a valid PCM Wave duration", () => {
    const sampleRate = 8_000;
    const samples = new Int16Array(sampleRate * 2);
    const bytes = encodeWav(samples, sampleRate);

    expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(bytes.toString("ascii", 8, 12)).toBe("WAVE");
    expect(wavDurationSeconds(bytes)).toBeCloseTo(2, 5);
    expect(wavDurationSeconds(Buffer.from("not a wave file"))).toBeNull();
  });

  it("synthesises original library tracks as real Wave bytes", () => {
    const track = synthesizeLibraryTrack("music-starlight");
    expect(track).not.toBeNull();
    expect(track!.mimeType).toBe("audio/wav");
    expect(track!.bytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wavDurationSeconds(track!.bytes)).toBeCloseTo(12, 0);
    expect(synthesizeLibraryTrack("missing-track")).toBeNull();
  });
});

describe("Piper voice connector", () => {
  it("parses a voice map and falls back to a single model path", () => {
    const parsed = parsePiperVoices(
      JSON.stringify({ "piper-amy": "/models/amy.onnx", "piper-bob": "/models/bob.onnx" }),
      undefined,
    );
    expect(Object.keys(parsed.voiceModels)).toEqual(["piper-amy", "piper-bob"]);
    expect(parsed.defaultVoiceId).toBe("piper-amy");

    const fallback = parsePiperVoices("not-json", "/models/default.onnx");
    expect(fallback.voiceModels).toEqual({ "piper-default": "/models/default.onnx" });
  });

  it("lists Piper as not configured by default", () => {
    const descriptor = describeProviders(DEFAULT_PROVIDER_CONFIG).find(
      (item) => item.id === "piper",
    );
    expect(descriptor).toMatchObject({ availability: "not_configured", isMock: false });
    expect(descriptor?.requiredEnv).toContain("PIPER_BINARY_PATH");
  });

  it("fails clearly when selected without a binary or a model", () => {
    const missingBinary = createProviderRegistry({
      ...DEFAULT_PROVIDER_CONFIG,
      selection: { ...DEFAULT_PROVIDER_CONFIG.selection, voice: "piper" },
    });
    expect(() => missingBinary.getVoiceProvider()).toThrow(/PIPER_BINARY_PATH/);

    const missingModel = createProviderRegistry({
      ...DEFAULT_PROVIDER_CONFIG,
      selection: { ...DEFAULT_PROVIDER_CONFIG.selection, voice: "piper" },
      piperBinaryPath: "/usr/local/bin/piper",
    });
    expect(() => missingModel.getVoiceProvider()).toThrow(/PIPER_VOICE_MODEL|PIPER_VOICES/);
  });

  it("runs an injected Piper runner and returns the produced file", async () => {
    const written: string[] = [];
    const provider = new PiperVoiceProvider({
      binaryPath: "/fake/piper",
      voiceModels: { "piper-amy": "/models/amy.onnx" },
      defaultVoiceId: "piper-amy",
      runner: async (input) => {
        written.push(`${input.modelPath}|${input.text}`);
        await writeFile(input.outputPath, encodeWav(new Int16Array(8_000), 8_000));
      },
    });

    expect(provider.isAvailable()).toBe(true);
    expect(provider.voiceIds).toEqual(["piper-amy"]);

    const result = await provider.generateVoice({
      text: "Once upon a time.",
      voiceId: "piper-amy",
      language: "en",
    });

    expect(written).toEqual(["/models/amy.onnx|Once upon a time."]);
    expect(result.audioPath).toBeTruthy();
    expect(result.mimeType).toBe("audio/wav");
    expect(result.durationSeconds).toBeCloseTo(1, 1);
    expect(result.meta).toMatchObject({ provider: "piper", isMock: false, simulated: false });

    const { rm } = await import("node:fs/promises");
    await rm(result.audioPath!, { force: true });
  });
});
