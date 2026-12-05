import { ProviderError, ProviderTimeoutError, ProviderUnavailableError, sleep } from "../errors";
import type {
  GenerateOptions,
  ImageGenerationResult,
  ImageProvider,
  ImageRequest,
  ProviderDescriptor,
} from "../types";

/**
 * Optional local image connector for ComfyUI.
 *
 * The operator supplies a workflow exported with "Save (API Format)". Tokens in
 * that workflow are replaced before it is queued:
 *
 *   {{PROMPT}} {{NEGATIVE_PROMPT}} {{WIDTH}} {{HEIGHT}} {{SEED}}
 *
 * Nothing here is used unless AI_IMAGE_PROVIDER=comfyui and both
 * COMFYUI_BASE_URL and COMFYUI_WORKFLOW_JSON are set. This connector has not
 * been verified against a live server in this environment, so the UI describes
 * it as configured rather than proven.
 */

export const COMFYUI_TOKENS = [
  "{{PROMPT}}",
  "{{NEGATIVE_PROMPT}}",
  "{{WIDTH}}",
  "{{HEIGHT}}",
  "{{SEED}}",
] as const;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Recursively replaces tokens inside a parsed workflow object. */
export function applyWorkflowTokens(
  value: unknown,
  tokens: Record<string, string | number>,
): unknown {
  if (typeof value === "string") {
    let result = value;
    for (const [token, replacement] of Object.entries(tokens)) {
      result = result.split(token).join(String(replacement));
    }
    return result;
  }

  if (Array.isArray(value)) {
    return value.map((item) => applyWorkflowTokens(item, tokens));
  }

  if (isRecord(value)) {
    const result: JsonRecord = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = applyWorkflowTokens(item, tokens);
    }
    return result;
  }

  return value;
}

export function parseComfyWorkflow(raw: string | undefined | null): JsonRecord | null {
  if (!raw?.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function mimeForFilename(filename: string): string {
  const extension = filename.toLowerCase().split(".").pop();
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "webp") return "image/webp";
  if (extension === "gif") return "image/gif";
  return "image/png";
}

interface ComfyImageRef {
  filename: string;
  subfolder: string;
  type: string;
}

function extractImages(entry: unknown): ComfyImageRef[] {
  if (!isRecord(entry) || !isRecord(entry.outputs)) return [];

  const images: ComfyImageRef[] = [];
  for (const node of Object.values(entry.outputs)) {
    if (!isRecord(node) || !Array.isArray(node.images)) continue;
    for (const item of node.images) {
      if (!isRecord(item) || typeof item.filename !== "string") continue;
      images.push({
        filename: item.filename,
        subfolder: typeof item.subfolder === "string" ? item.subfolder : "",
        type: typeof item.type === "string" ? item.type : "output",
      });
    }
  }
  return images;
}

function workflowErrorState(entry: unknown): string | null {
  if (!isRecord(entry) || !isRecord(entry.status)) return null;
  const status = entry.status;
  if (status.status_str === "error" || status.completed === false) {
    return "ComfyUI reported that the workflow did not complete.";
  }
  return null;
}

export interface ComfyUIImageProviderConfig {
  baseUrl: string;
  workflowJson: string;
  timeoutMs?: number;
}

export class ComfyUIImageProvider implements ImageProvider {
  readonly descriptor: ProviderDescriptor;
  private readonly baseUrl: string;
  private readonly workflow: JsonRecord | null;
  private readonly timeoutMs: number;

  constructor(config: ComfyUIImageProviderConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.workflow = parseComfyWorkflow(config.workflowJson);
    this.timeoutMs = config.timeoutMs ?? 120_000;

    const configured = Boolean(this.baseUrl) && Boolean(this.workflow);
    this.descriptor = {
      id: "comfyui",
      name: "ComfyUI (local images)",
      kind: "image",
      isMock: false,
      availability: configured ? "available" : "not_configured",
      reason: configured
        ? "Configured. Prompts are sent to your local ComfyUI server; this connector requires a live GPU workflow."
        : !this.baseUrl
          ? "Set COMFYUI_BASE_URL to use a local Stable Diffusion workflow."
          : "Set COMFYUI_WORKFLOW_JSON to a workflow exported in API format.",
      requiredEnv: ["COMFYUI_BASE_URL", "COMFYUI_WORKFLOW_JSON"],
    };
  }

  isAvailable(): boolean {
    return Boolean(this.baseUrl) && this.workflow !== null;
  }

  private async request(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1_000, timeoutMs));

    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new ProviderTimeoutError("comfyui", Math.max(1_000, timeoutMs));
      }
      throw new ProviderError("Could not reach the local ComfyUI server.", {
        code: "PROVIDER_UNREACHABLE",
        provider: "comfyui",
        retryable: true,
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async generateImage(
    request: ImageRequest,
    options?: GenerateOptions,
  ): Promise<ImageGenerationResult> {
    if (!this.isAvailable() || !this.workflow) {
      throw new ProviderUnavailableError(
        this.descriptor.reason ?? "ComfyUI is not configured.",
        "comfyui",
      );
    }

    const startedAt = Date.now();
    const timeoutMs = options?.timeoutMs ?? this.timeoutMs;
    const deadline = startedAt + timeoutMs;
    const seed = request.seed ?? Math.floor(Math.random() * 2_147_483_647);

    const workflow = applyWorkflowTokens(this.workflow, {
      "{{PROMPT}}": request.prompt,
      "{{NEGATIVE_PROMPT}}": request.negativePrompt ?? "",
      "{{WIDTH}}": request.width,
      "{{HEIGHT}}": request.height,
      "{{SEED}}": seed,
    });

    const queued = await this.request(
      `${this.baseUrl}/prompt`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: workflow, client_id: `tinytots-${crypto.randomUUID()}` }),
      },
      Math.min(30_000, Math.max(1_000, deadline - Date.now())),
    );

    if (!queued.ok) {
      throw new ProviderError(`ComfyUI rejected the workflow (HTTP ${queued.status}).`, {
        code: "PROVIDER_BAD_REQUEST",
        provider: "comfyui",
      });
    }

    const queuedBody: unknown = await queued.json().catch(() => null);
    const promptId =
      isRecord(queuedBody) && typeof queuedBody.prompt_id === "string" ? queuedBody.prompt_id : null;
    if (!promptId) {
      throw new ProviderError("ComfyUI did not return a prompt id.", {
        code: "PROVIDER_BAD_RESPONSE",
        provider: "comfyui",
      });
    }

    let references: ComfyImageRef[] = [];

    while (Date.now() < deadline) {
      const remaining = deadline - Date.now();
      const history = await this.request(
        `${this.baseUrl}/history/${encodeURIComponent(promptId)}`,
        { method: "GET" },
        Math.min(15_000, Math.max(1_000, remaining)),
      );

      if (history.ok) {
        const payload: unknown = await history.json().catch(() => null);
        const entry = isRecord(payload) ? payload[promptId] : undefined;
        if (entry) {
          const failure = workflowErrorState(entry);
          if (failure) {
            throw new ProviderError(failure, {
              code: "PROVIDER_WORKFLOW_FAILED",
              provider: "comfyui",
            });
          }

          references = extractImages(entry);
          if (references.length > 0) break;
        }
      }

      await sleep(Math.min(1_000, Math.max(100, deadline - Date.now())));
      if (options?.signal?.aborted) {
        throw new ProviderError("Image generation was cancelled.", {
          code: "PROVIDER_CANCELLED",
          provider: "comfyui",
        });
      }
    }

    if (references.length === 0) {
      throw new ProviderTimeoutError("comfyui", timeoutMs);
    }

    const images = [];
    for (const reference of references.slice(0, 4)) {
      const params = new URLSearchParams({
        filename: reference.filename,
        subfolder: reference.subfolder,
        type: reference.type,
      });
      const file = await this.request(
        `${this.baseUrl}/view?${params.toString()}`,
        { method: "GET" },
        Math.min(30_000, Math.max(1_000, deadline - Date.now())),
      );

      if (!file.ok) {
        throw new ProviderError(`ComfyUI could not return ${reference.filename}.`, {
          code: "PROVIDER_BAD_RESPONSE",
          provider: "comfyui",
        });
      }

      const bytes = Buffer.from(await file.arrayBuffer());
      const mime = mimeForFilename(reference.filename);
      images.push({
        filePath: null,
        previewDataUri: `data:${mime};base64,${bytes.toString("base64")}`,
        width: request.width,
        height: request.height,
        seed,
      });
    }

    return {
      images,
      meta: {
        provider: "comfyui",
        model: "workflow",
        isMock: false,
        simulated: false,
        durationMs: Date.now() - startedAt,
        note: "Generated locally with ComfyUI. Review before publishing.",
      },
    };
  }
}
