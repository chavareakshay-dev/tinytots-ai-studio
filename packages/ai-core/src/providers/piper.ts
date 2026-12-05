import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ProviderError, ProviderTimeoutError } from "../errors";
import type {
  GenerateOptions,
  ProviderDescriptor,
  VoiceGenerationResult,
  VoiceProvider,
  VoiceRequest,
} from "../types";
import { wavDurationSeconds } from "../audio/wav";

/**
 * Optional local text-to-speech connector for Piper.
 *
 * Nothing runs unless AI_VOICE_PROVIDER=piper, PIPER_BINARY_PATH points at the
 * Piper executable and at least one voice model is configured (PIPER_VOICE_MODEL
 * or PIPER_VOICES). This connector has not been verified against a real Piper
 * install in this environment, so the UI calls it configured, not proven.
 */

const VOICE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

export interface PiperVoiceConfig {
  binaryPath: string;
  /** voice id -> absolute .onnx model path */
  voiceModels: Record<string, string>;
  defaultVoiceId: string;
  timeoutMs?: number;
  runner?: PiperRunner;
}

export interface PiperRunInput {
  binaryPath: string;
  modelPath: string;
  text: string;
  outputPath: string;
  speed: number;
  timeoutMs: number;
  signal?: AbortSignal;
}

export type PiperRunner = (input: PiperRunInput) => Promise<void>;

export function parsePiperVoices(
  voicesJson: string | undefined,
  fallbackModel: string | undefined,
): { voiceModels: Record<string, string>; defaultVoiceId: string } {
  const voiceModels: Record<string, string> = {};

  if (voicesJson?.trim()) {
    try {
      const parsed: unknown = JSON.parse(voicesJson);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [id, model] of Object.entries(parsed)) {
          if (typeof model === "string" && model.trim() && VOICE_ID_PATTERN.test(id)) {
            voiceModels[id] = model.trim();
          }
        }
      }
    } catch {
      // Invalid JSON is reported through the provider status, not thrown here.
    }
  }

  if (Object.keys(voiceModels).length === 0 && fallbackModel?.trim()) {
    voiceModels["piper-default"] = fallbackModel.trim();
  }

  return {
    voiceModels,
    defaultVoiceId: Object.keys(voiceModels)[0] ?? "piper-default",
  };
}

/** Runs the Piper CLI, writes text to stdin and lets it own the output file. */
export const spawnPiperRunner: PiperRunner = (input) =>
  new Promise((resolve, reject) => {
    const args = ["--model", input.modelPath, "--output_file", input.outputPath];
    if (Number.isFinite(input.speed) && input.speed > 0 && input.speed !== 1) {
      args.push("--length_scale", String(1 / input.speed));
    }

    const child = spawn(input.binaryPath, args, {
      windowsHide: true,
      stdio: ["pipe", "ignore", "pipe"],
    });

    let stderr = "";
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };

    const timer = setTimeout(() => {
      child.kill();
      finish(new ProviderTimeoutError("piper", input.timeoutMs));
    }, input.timeoutMs);

    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderr.length < 4_000) stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => finish(error));
    child.on("close", (code) => {
      if (code === 0) finish();
      else {
        finish(
          new ProviderError(
            `Piper exited with code ${code ?? "unknown"}${stderr ? `: ${stderr.trim().slice(0, 300)}` : ""}`,
            { code: "PROVIDER_FAILED", provider: "piper" },
          ),
        );
      }
    });

    input.signal?.addEventListener("abort", () => {
      child.kill();
      finish(new ProviderError("Piper synthesis was cancelled.", { provider: "piper" }));
    });

    child.stdin?.end(input.text);
  });

export class PiperVoiceProvider implements VoiceProvider {
  readonly descriptor: ProviderDescriptor;
  readonly voiceIds: string[];
  private readonly config: PiperVoiceConfig;
  private readonly runner: PiperRunner;

  constructor(config: PiperVoiceConfig) {
    this.config = config;
    this.runner = config.runner ?? spawnPiperRunner;
    this.voiceIds = Object.keys(config.voiceModels);
    const ready = Boolean(config.binaryPath) && this.voiceIds.length > 0;

    this.descriptor = {
      id: "piper",
      name: "Piper (local TTS)",
      kind: "voice",
      isMock: false,
      availability: ready ? "available" : "not_configured",
      reason: ready
        ? `Configured with ${this.voiceIds.length} local voice model${this.voiceIds.length === 1 ? "" : "s"}. Synthesis runs on this server; it has not been connectivity-verified here.`
        : "Set PIPER_BINARY_PATH and PIPER_VOICE_MODEL (or PIPER_VOICES) to synthesise narration locally.",
      requiredEnv: ["PIPER_BINARY_PATH", "PIPER_VOICE_MODEL"],
    };
  }

  isAvailable(): boolean {
    return this.descriptor.availability === "available";
  }

  async generateVoice(
    request: VoiceRequest,
    options?: GenerateOptions,
  ): Promise<VoiceGenerationResult> {
    const startedAt = Date.now();
    const voiceId = this.config.voiceModels[request.voiceId]
      ? request.voiceId
      : this.config.defaultVoiceId;
    const modelPath = this.config.voiceModels[voiceId];

    if (!modelPath) {
      throw new ProviderError("No Piper voice model is configured.", {
        code: "PROVIDER_NOT_CONFIGURED",
        provider: "piper",
      });
    }

    const outputPath = path.join(tmpdir(), `tinytots-piper-${randomUUID()}.wav`);

    try {
      await this.runner({
        binaryPath: this.config.binaryPath,
        modelPath,
        text: request.text,
        outputPath,
        speed: request.speed ?? 1,
        timeoutMs: options?.timeoutMs ?? this.config.timeoutMs ?? 60_000,
        signal: options?.signal,
      });

      const info = await stat(outputPath).catch(() => null);
      if (!info || info.size <= 44) {
        throw new ProviderError("Piper did not produce an audio file.", {
          code: "PROVIDER_FAILED",
          provider: "piper",
        });
      }

      const bytes = await readFile(outputPath);
      const durationSeconds = wavDurationSeconds(bytes) ?? Math.max(1, request.text.split(/\s+/).filter(Boolean).length / 2.6);

      return {
        audioPath: outputPath,
        mimeType: "audio/wav",
        durationSeconds: Math.round(durationSeconds * 10) / 10,
        meta: {
          provider: "piper",
          model: path.basename(modelPath),
          isMock: false,
          simulated: false,
          durationMs: Date.now() - startedAt,
          note: "Synthesised locally with Piper.",
        },
      };
    } catch (error) {
      await rm(outputPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }
}
