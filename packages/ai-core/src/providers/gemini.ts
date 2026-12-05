import { ProviderError, ProviderUnavailableError } from "../errors";
import type {
  GenerateOptions,
  ProviderDescriptor,
  ScriptGenerationResult,
  ScriptProvider,
  ScriptRequest,
} from "../types";
import { postJson } from "./http";
import { normalizeScriptPayload, parseJsonObject } from "./script-payload";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

const SYSTEM_INSTRUCTION = [
  "You are a careful writer of short, gentle animated stories for children.",
  "Return only JSON. Do not use Markdown or code fences.",
  "The JSON shape is:",
  '{"title":string,"logline":string,"scenes":[{"title":string,"description":string,"narration":string,"visualPrompt":string,"cameraDirection":string,"animationInstruction":string,"durationSeconds":number}]}',
  "Write 3 to 12 scenes. Each scene needs one or two short narration sentences.",
  "Visual prompts must describe a flat 2D children's animation and must say no text.",
  "Camera directions and animation instructions must be concrete and gentle.",
  "Keep the story age-appropriate. Avoid fear, violence, brands and real people.",
].join("\n");

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    logline: { type: "STRING" },
    scenes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          description: { type: "STRING" },
          narration: { type: "STRING" },
          visualPrompt: { type: "STRING" },
          cameraDirection: { type: "STRING" },
          animationInstruction: { type: "STRING" },
          durationSeconds: { type: "NUMBER" },
        },
        required: [
          "title",
          "description",
          "narration",
          "visualPrompt",
          "cameraDirection",
          "animationInstruction",
          "durationSeconds",
        ],
      },
    },
  },
  required: ["title", "logline", "scenes"],
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractText(payload: unknown): string {
  if (!isRecord(payload)) {
    throw new ProviderError("Gemini returned an unexpected response shape.", {
      code: "PROVIDER_BAD_RESPONSE",
      provider: "gemini",
    });
  }

  const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
  const first = candidates[0];
  if (!isRecord(first)) {
    throw new ProviderError("Gemini returned no candidates.", {
      code: "PROVIDER_BAD_RESPONSE",
      provider: "gemini",
    });
  }

  const content = isRecord(first.content) ? first.content : null;
  const parts = content && Array.isArray(content.parts) ? content.parts : [];
  const text = parts
    .filter(isRecord)
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();

  if (!text) {
    const reason = typeof first.finishReason === "string" ? first.finishReason : "empty response";
    throw new ProviderError(`Gemini returned no text (${reason}).`, {
      code: "PROVIDER_BAD_RESPONSE",
      provider: "gemini",
    });
  }

  return text;
}

export interface GeminiScriptProviderConfig {
  apiKey: string;
  model?: string;
  timeoutMs?: number;
}

export class GeminiScriptProvider implements ScriptProvider {
  readonly descriptor: ProviderDescriptor;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(config: GeminiScriptProviderConfig) {
    this.apiKey = config.apiKey.trim();
    this.model = config.model?.trim() || "gemini-2.0-flash";
    this.timeoutMs = config.timeoutMs ?? 60_000;
    this.descriptor = {
      id: "gemini",
      name: "Google Gemini",
      kind: "script",
      isMock: false,
      availability: this.apiKey ? "available" : "not_configured",
      reason: this.apiKey
        ? "Configured. Script generation sends your idea to the Google Gemini API."
        : "Set GEMINI_API_KEY to use Gemini for script generation.",
      requiredEnv: ["GEMINI_API_KEY"],
    };
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey);
  }

  async generateScript(
    request: ScriptRequest,
    options?: GenerateOptions,
  ): Promise<ScriptGenerationResult> {
    if (!this.apiKey) {
      throw new ProviderUnavailableError(
        "Gemini is selected but GEMINI_API_KEY is not configured.",
        "gemini",
      );
    }

    const startedAt = Date.now();
    const prompt = [
      `Story idea: ${request.prompt}`,
      `Language: ${request.language}`,
      `Target age: ${request.targetAge}`,
      `Total duration: about ${request.durationSeconds} seconds`,
      request.tone ? `Tone: ${request.tone}` : "Tone: warm and playful",
      "Return the JSON object only.",
    ].join("\n");

    const payload = await postJson({
      url: `${ENDPOINT}/${encodeURIComponent(this.model)}:generateContent`,
      headers: { "x-goog-api-key": this.apiKey },
      body: {
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      },
      provider: "gemini",
      timeoutMs: options?.timeoutMs ?? this.timeoutMs,
      signal: options?.signal,
    });

    const parsed = parseJsonObject(extractText(payload), "gemini");
    const normalized = normalizeScriptPayload(parsed, request, "gemini");

    return {
      ...normalized,
      meta: {
        provider: "gemini",
        model: this.model,
        isMock: false,
        simulated: false,
        durationMs: Date.now() - startedAt,
        note: "Generated by the Google Gemini API. Review before publishing.",
      },
    };
  }
}
