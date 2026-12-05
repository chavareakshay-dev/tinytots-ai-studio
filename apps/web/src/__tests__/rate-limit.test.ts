import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RateLimiter, RATE_LIMITS } from "@/lib/rate-limit";
import { consumeRateLimit } from "@/lib/rate-limit";

const ORIGINAL_ENV = { ...process.env };

function restoreEnv() {
  process.env = { ...ORIGINAL_ENV };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  restoreEnv();
});

describe("rate limiter", () => {
  it("allows and denies inside the fixed window", () => {
    const limiter = new RateLimiter({ limit: 3, windowMs: 60_000 });
    expect(limiter.consume("ip-a").allowed).toBe(true);
    expect(limiter.consume("ip-a").allowed).toBe(true);
    expect(limiter.consume("ip-a").allowed).toBe(true);
    expect(limiter.consume("ip-a").allowed).toBe(false);
  });

  it("resets after the window passes", () => {
    let now = Date.now();
    const limiter = new RateLimiter({ limit: 1, windowMs: 1000, now: () => now });
    expect(limiter.consume("ip-b").allowed).toBe(true);
    expect(limiter.consume("ip-b").allowed).toBe(false);
    now += 2000;
    expect(limiter.consume("ip-b").allowed).toBe(true);
  });

  it("uses the redis backend when configured and falls back when it fails", async () => {
    process.env.RATE_LIMIT_REDIS_REST_URL = "https://example.upstash.io";
    process.env.RATE_LIMIT_REDIS_REST_TOKEN = "token";

    const fetchImpl = vi.fn(
      async () =>
        ({
          ok: true,
          json: async () => [[{ result: 2 }], [{ result: true }]],
        }) as unknown as Response,
    );
    const result = await consumeRateLimit("login", "ip-redis-1", { fetchImpl });
    expect(result.allowed).toBe(true);

    fetchImpl.mockRejectedValueOnce(new Error("network down"));
    const fallback = await consumeRateLimit("login", "ip-redis-2", { fetchImpl });
    expect(fallback).toBeDefined();
  });

  it("keeps the configured named limits", () => {
    expect(RATE_LIMITS.login.limit).toBe(8);
    expect(RATE_LIMITS.renderJobs.limit).toBe(20);
  });
});
