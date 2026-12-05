import { clamp } from "@tinytots/shared";
import { ProviderError } from "../errors";
import type { ScriptRequest, ScriptSceneDraft } from "../types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function number(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function badResponse(provider: string, detail?: string): ProviderError {
  return new ProviderError(
    `The ${provider} response did not contain a usable script${detail ? ` (${detail})` : ""}.`,
    { code: "PROVIDER_BAD_RESPONSE", provider },
  );
}

/** Accepts plain JSON or JSON wrapped in a Markdown code fence. */
export function parseJsonObject(raw: string, provider: string): Record<string, unknown> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw badResponse(provider, "no JSON object");

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw badResponse(provider, "invalid JSON");
  }

  if (!isRecord(parsed)) throw badResponse(provider, "expected an object");
  return parsed;
}

/**
 * Normalises model output into the exact shape the rest of the app expects.
 * Missing optional direction is filled with a useful default; a response with
 * no usable scenes is rejected rather than shown as a successful generation.
 */
export function normalizeScriptPayload(
  payload: Record<string, unknown>,
  request: ScriptRequest,
  provider: string,
): { title: string; logline: string; scenes: ScriptSceneDraft[] } {
  const rawScenes = Array.isArray(payload.scenes) ? payload.scenes : [];
  if (rawScenes.length === 0) throw badResponse(provider, "no scenes");

  const scenes: ScriptSceneDraft[] = [];

  rawScenes.slice(0, 12).forEach((raw, index) => {
    if (!isRecord(raw)) return;

    const description = text(raw.description);
    const narration = text(raw.narration);
    if (!description && !narration) return;

    scenes.push({
      title: text(raw.title) || `Scene ${index + 1}`,
      description: description || narration,
      narration,
      visualPrompt:
        text(raw.visualPrompt) ||
        `2D children's animation, ${description || narration}, no text`,
      cameraDirection: text(raw.cameraDirection) || "Slow push-in, eye level",
      animationInstruction:
        text(raw.animationInstruction) ||
        "Gentle parallax with natural character movement.",
      durationSeconds: clamp(number(raw.durationSeconds) ?? 8, 1, 60),
    });
  });

  if (scenes.length === 0) throw badResponse(provider, "no usable scenes");

  return {
    title: text(payload.title) || `Story: ${request.prompt.slice(0, 60)}`,
    logline:
      text(payload.logline) ||
      `A ${request.targetAge}-friendly story about ${request.prompt.slice(0, 120)}.`,
    scenes,
  };
}
