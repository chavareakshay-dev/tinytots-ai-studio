export class ProviderError extends Error {
  readonly code: string;
  readonly provider: string;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: { code?: string; provider?: string; retryable?: boolean; cause?: unknown } = {},
  ) {
    super(message);
    this.name = "ProviderError";
    this.code = options.code ?? "PROVIDER_ERROR";
    this.provider = options.provider ?? "unknown";
    this.retryable = options.retryable ?? false;
    if (options.cause !== undefined) this.cause = options.cause;
  }
}

export class ProviderConfigurationError extends ProviderError {
  constructor(message: string, provider = "unknown") {
    super(message, { code: "PROVIDER_NOT_CONFIGURED", provider });
    this.name = "ProviderConfigurationError";
  }
}

export class ProviderTimeoutError extends ProviderError {
  constructor(provider: string, timeoutMs: number) {
    super(`Provider "${provider}" timed out after ${timeoutMs}ms.`, {
      code: "PROVIDER_TIMEOUT",
      provider,
      retryable: true,
    });
    this.name = "ProviderTimeoutError";
  }
}

export class ProviderUnavailableError extends ProviderError {
  constructor(message: string, provider = "unknown") {
    super(message, { code: "PROVIDER_UNAVAILABLE", provider });
    this.name = "ProviderUnavailableError";
  }
}

/** Reject if the promise does not settle in time. Cleans up its timer. */
export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new ProviderTimeoutError(label, timeoutMs));
    }, timeoutMs);
    if (typeof timer === "object" && "unref" in timer) timer.unref();
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  shouldRetry?: (error: unknown) => boolean;
}

/** Bounded exponential backoff with abort support. */
export async function withRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 250);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 2_000);
  const shouldRetry = options.shouldRetry ?? (() => true);

  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (options.signal?.aborted) throw new Error("Operation aborted.");
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const isLast = attempt === attempts - 1;
      if (isLast || !shouldRetry(error)) break;
      const delay = Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);
      await sleep(delay);
    }
  }
  throw lastError;
}
