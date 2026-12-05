import { ProviderError, ProviderTimeoutError } from "../errors";

export interface JsonRequestOptions {
  url: string;
  body: unknown;
  provider: string;
  timeoutMs: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function combineSignals(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any(signals);

  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return controller.signal;
}

/**
 * Small fetch wrapper for provider connectors. It never logs request headers,
 * so API keys cannot leak into server logs. Non-2xx responses become typed
 * errors with a bounded, sanitised message.
 */
export async function postJson(options: JsonRequestOptions): Promise<unknown> {
  const timeoutMs = Math.max(1_000, options.timeoutMs);
  const timeoutController = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);

  const signals = options.signal
    ? [options.signal, timeoutController.signal]
    : [timeoutController.signal];

  try {
    const response = await fetch(options.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...options.headers,
      },
      body: JSON.stringify(options.body),
      signal: combineSignals(signals),
    });

    const raw = await response.text();

    if (!response.ok) {
      const detail = raw.replace(/\s+/g, " ").trim().slice(0, 300);
      throw new ProviderError(
        `${options.provider} returned HTTP ${response.status}${detail ? `: ${detail}` : "."}`,
        {
          code: "PROVIDER_HTTP_ERROR",
          provider: options.provider,
          retryable: response.status === 429 || response.status >= 500,
        },
      );
    }

    try {
      return JSON.parse(raw) as unknown;
    } catch {
      throw new ProviderError(`${options.provider} returned a non-JSON response.`, {
        code: "PROVIDER_BAD_RESPONSE",
        provider: options.provider,
      });
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (timedOut) throw new ProviderTimeoutError(options.provider, timeoutMs);
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderError(`${options.provider} request was cancelled.`, {
        code: "PROVIDER_CANCELLED",
        provider: options.provider,
        cause: error,
      });
    }
    throw new ProviderError(`${options.provider} could not be reached.`, {
      code: "PROVIDER_NETWORK_ERROR",
      provider: options.provider,
      retryable: true,
      cause: error,
    });
  } finally {
    clearTimeout(timer);
  }
}
