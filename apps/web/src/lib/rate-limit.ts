/**
 * In-memory fixed-window rate limiting. Suitable for a single Node process
 * (local development and the current single-instance deployment). Replace the
 * store with Redis/Upstash before running multiple instances in production.
 */

export const RATE_LIMITS = {
  login: { limit: 8, windowMs: 15 * 60_000 },
  register: { limit: 5, windowMs: 60 * 60_000 },
  passwordReset: { limit: 5, windowMs: 60 * 60_000 },
  sensitive: { limit: 20, windowMs: 15 * 60_000 },
  api: { limit: 120, windowMs: 60_000 },
  aiGeneration: { limit: 20, windowMs: 60 * 60_000 },
  imageGeneration: { limit: 40, windowMs: 60 * 60_000 },
  voiceGeneration: { limit: 30, windowMs: 60 * 60_000 },
  audioLibrary: { limit: 60, windowMs: 60 * 60_000 },
  renderJobs: { limit: 20, windowMs: 60 * 60_000 },
  billing: { limit: 5, windowMs: 60 * 60_000 },
} as const;

export type RateLimitName = keyof typeof RATE_LIMITS;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export class RateLimiter {
  readonly limit: number;
  readonly windowMs: number;
  private readonly hits = new Map<string, number[]>();
  private readonly now: () => number;

  constructor(options: { limit: number; windowMs: number; now?: () => number }) {
    this.limit = Math.max(1, options.limit);
    this.windowMs = Math.max(1, options.windowMs);
    this.now = options.now ?? Date.now;
  }

  consume(key: string): RateLimitResult {
    const now = this.now();
    const windowStart = now - this.windowMs;
    const existing = this.hits.get(key) ?? [];
    const recent = existing.filter((timestamp) => timestamp > windowStart);

    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      const earliest = recent[0] ?? now;
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(0, earliest + this.windowMs - now),
      };
    }

    recent.push(now);
    this.hits.set(key, recent);
    this.pruneIfLarge();

    return {
      allowed: true,
      remaining: this.limit - recent.length,
      retryAfterMs: 0,
    };
  }

  reset(key?: string): void {
    if (key) {
      this.hits.delete(key);
    } else {
      this.hits.clear();
    }
  }

  private pruneIfLarge(): void {
    if (this.hits.size < 10_000) return;
    const cutoff = this.now() - this.windowMs;
    for (const [key, timestamps] of this.hits) {
      if (!timestamps.some((timestamp) => timestamp > cutoff)) this.hits.delete(key);
    }
  }
}

const globalForRateLimit = globalThis as unknown as {
  __tinytotsRateLimiters?: Map<RateLimitName, RateLimiter>;
};

function limiterRegistry(): Map<RateLimitName, RateLimiter> {
  globalForRateLimit.__tinytotsRateLimiters ??= new Map();
  return globalForRateLimit.__tinytotsRateLimiters;
}

export function getRateLimiter(name: RateLimitName): RateLimiter {
  const registry = limiterRegistry();
  let limiter = registry.get(name);
  if (!limiter) {
    const config = RATE_LIMITS[name];
    limiter = new RateLimiter(config);
    registry.set(name, limiter);
  }
  return limiter;
}

// ---------------------------------------------------------------------------
// Redis-backed fixed window (Phase 6). Upstash exposes a REST API that accepts
// a pipeline of commands in one POST, e.g. [["INCR", key], ["PEXPIRE", key, ms, "NX"]].
// When the variables are not set the in-memory limiter above is used, which is
// correct for a single process (local dev / single instance).
// ---------------------------------------------------------------------------

export interface RateLimitRemoteConfig {
  baseUrl: string;
  token: string;
}

export function getRateLimitRemoteConfig(): RateLimitRemoteConfig | null {
  const url = process.env.RATE_LIMIT_REDIS_REST_URL?.trim();
  const token = process.env.RATE_LIMIT_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { baseUrl: url.replace(/\/$/, ""), token };
}

export interface ConsumeRateLimitOptions {
  fetchImpl?: typeof fetch;
}

/**
 * Consumes one hit against a named limit. Async so a Redis-backed store can be
 * used; falls back to the in-memory limiter when Redis is not configured or the
 * round-trip fails.
 */
export async function consumeRateLimit(
  name: RateLimitName,
  key: string,
  options: ConsumeRateLimitOptions = {},
): Promise<RateLimitResult> {
  const config = getRateLimitRemoteConfig();
  const limiter = getRateLimiter(name);

  if (config) {
    try {
      const response = await (options.fetchImpl ?? fetch)(
        `${config.baseUrl}/pipeline`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([
            ["INCR", key],
            ["PEXPIRE", key, String(limiter.windowMs), "NX"],
          ]),
        },
      );

      if (response.ok) {
        const data: unknown = await response.json();
        const results = Array.isArray(data)
          ? (data as Array<{ result?: number | boolean }>)
          : ((data as { result?: Array<{ result?: number | boolean }> })?.result ?? []);
        const count = Number(results?.[0]?.result ?? 0);
        const allowed = count <= limiter.limit;

        if (allowed) {
          return { allowed: true, remaining: Math.max(0, limiter.limit - count), retryAfterMs: 0 };
        }

        // Fixed-window approximation: the window restarts at the next tick.
        const retryAfterMs = Math.max(0, limiter.windowMs - (Date.now() % (limiter.windowMs || 1)));
        return { allowed: false, remaining: 0, retryAfterMs };
      }
    } catch (error) {
      console.error("[rate-limit] redis backend failed, falling back to memory", error);
    }
  }

  const result = limiter.consume(key);
  return Promise.resolve(result);
}

/**
 * Best-effort client IP. Forwarded headers are only trustworthy behind a
 * proxy you control; deploy behind Cloudflare/nginx with header stripping.
 */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}

export function formatRetryAfter(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}
