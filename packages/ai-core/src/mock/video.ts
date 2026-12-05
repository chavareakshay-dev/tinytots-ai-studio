import type {
  GenerateOptions,
  ProviderDescriptor,
  VideoGenerationResult,
  VideoProvider,
  VideoRequest,
} from "../types";

const DESCRIPTOR: ProviderDescriptor = {
  id: "mock",
  name: "Mock Video Provider",
  kind: "video",
  isMock: true,
  availability: "available",
  reason:
    "Simulates job metadata only. It never creates a video file and must not be presented as animation.",
  requiredEnv: [],
};

export class MockVideoProvider implements VideoProvider {
  readonly descriptor = DESCRIPTOR;

  isAvailable(): boolean {
    return true;
  }

  async generateVideo(
    request: VideoRequest,
    _options?: GenerateOptions,
  ): Promise<VideoGenerationResult> {
    const startedAt = Date.now();
    return {
      videoPath: null,
      durationSeconds: request.durationSeconds,
      meta: {
        provider: "mock",
        isMock: true,
        simulated: true,
        durationMs: Date.now() - startedAt,
        note: "Simulated response: no video file was produced. Configure a real animation provider to render motion.",
      },
    };
  }
}
