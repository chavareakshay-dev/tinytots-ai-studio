import type {
  GenerateOptions,
  ProviderDescriptor,
  VoiceGenerationResult,
  VoiceProvider,
  VoiceRequest,
} from "../types";
import { synthesizeMockNarration } from "../audio/wav";

const DESCRIPTOR: ProviderDescriptor = {
  id: "mock",
  name: "Mock Voice Provider",
  kind: "voice",
  isMock: true,
  availability: "available",
  reason:
    "Produces a short labelled tone to preview narration timing. It is not speech and no TTS model is called.",
  requiredEnv: [],
};

/**
 * The mock provider returns a real (but clearly labelled) Wave tone whose length
 * follows the narration text. This makes previews and timing testable without
 * pretending that any speech was synthesised.
 */
export class MockVoiceProvider implements VoiceProvider {
  readonly descriptor = DESCRIPTOR;

  isAvailable(): boolean {
    return true;
  }

  async generateVoice(
    request: VoiceRequest,
    _options?: GenerateOptions,
  ): Promise<VoiceGenerationResult> {
    const startedAt = Date.now();
    const preview = synthesizeMockNarration(request.text, request.voiceId);

    return {
      audioPath: null,
      audioDataUri: `data:audio/wav;base64,${preview.bytes.toString("base64")}`,
      mimeType: preview.mimeType,
      durationSeconds: preview.durationSeconds,
      meta: {
        provider: "mock",
        isMock: true,
        simulated: true,
        durationMs: Date.now() - startedAt,
        note: "Mock narration tone, not speech. No TTS model was called.",
      },
    };
  }
}
