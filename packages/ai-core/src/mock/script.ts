import type {
  GenerateOptions,
  ProviderDescriptor,
  ScriptGenerationResult,
  ScriptProvider,
  ScriptRequest,
  ScriptSceneDraft,
} from "../types";
import { clamp } from "@tinytots/shared";
import { hashString, seededPick } from "./deterministic";

const BEATS = [
  {
    title: "Meet the world",
    description: "Introduce the setting and the main character with a warm establishing shot.",
    camera: "Slow push-in, eye level",
  },
  {
    title: "A small problem",
    description: "Something goes slightly wrong, inviting curiosity without fear.",
    camera: "Medium shot, gentle pan right",
  },
  {
    title: "Idea sparks",
    description: "The character notices a clue and decides to act.",
    camera: "Close-up on the character, soft focus background",
  },
  {
    title: "Try and learn",
    description: "A playful attempt shows the lesson in action.",
    camera: "Wide shot, steady follow",
  },
  {
    title: "Happy ending",
    description: "The problem resolves and the lesson is named simply.",
    camera: "Pull back to a warm wide shot",
  },
] as const;

const ADJECTIVES = ["sunny", "curious", "gentle", "colorful", "friendly"] as const;

const DESCRIPTOR: ProviderDescriptor = {
  id: "mock",
  name: "Mock Script Provider",
  kind: "script",
  isMock: true,
  availability: "available",
  reason: "Deterministic placeholder output for development and tests. No AI model is called.",
  requiredEnv: [],
};

export class MockScriptProvider implements ScriptProvider {
  readonly descriptor = DESCRIPTOR;

  isAvailable(): boolean {
    return true;
  }

  async generateScript(
    request: ScriptRequest,
    _options?: GenerateOptions,
  ): Promise<ScriptGenerationResult> {
    const startedAt = Date.now();
    const prompt = request.prompt.trim();
    const seed = hashString(`${prompt}|${request.language}|${request.targetAge}`);
    const sceneCount = clamp(Math.round(request.durationSeconds / 8), 3, 12);
    const perScene = Math.max(3, Math.round((request.durationSeconds / sceneCount) * 10) / 10);
    const adjective = seededPick(ADJECTIVES, seed);

    const scenes: ScriptSceneDraft[] = Array.from({ length: sceneCount }, (_, index) => {
      const beat = BEATS[index % BEATS.length] as (typeof BEATS)[number];
      const sceneNumber = index + 1;
      return {
        title: `${beat.title} (mock scene ${sceneNumber})`,
        description: `${beat.description} Theme: ${prompt.slice(0, 140) || "an untitled idea"}.`,
        narration: `Mock narration ${sceneNumber}: our ${adjective} friend takes one small step in the story.`,
        visualPrompt: `Flat 2D children's cartoon, ${adjective} palette, ${prompt.slice(0, 120)}, scene ${sceneNumber}, no text`,
        cameraDirection: beat.camera,
        animationInstruction:
          index % 2 === 0
            ? "Gentle parallax on the background; character blinks once."
            : "Soft bounce loop; leaves drift across the foreground.",
        durationSeconds: perScene,
      };
    });

    return {
      title: `Mock storyboard: ${prompt.slice(0, 60) || "Untitled"}`,
      logline: `A ${request.targetAge}-friendly short about ${prompt.slice(0, 120) || "a new idea"}.`,
      scenes,
      meta: {
        provider: "mock",
        isMock: true,
        simulated: true,
        durationMs: Date.now() - startedAt,
        note: "Mock output for development only. No language model was called.",
      },
    };
  }
}
