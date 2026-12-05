import { describe, expect, it } from "vitest";
import {
  clamp,
  formatDate,
  getInitials,
  pluralize,
  safeRedirectPath,
  startOfMonth,
  truncate,
  wordCount,
} from "@tinytots/shared";
import { RateLimiter, formatRetryAfter, getClientIp } from "@/lib/rate-limit";

describe("safeRedirectPath", () => {
  it("keeps same-origin absolute paths", () => {
    expect(safeRedirectPath("/dashboard/projects?tab=1")).toBe("/dashboard/projects?tab=1");
  });

  it.each(["https://evil.example", "//evil.example", "/\\evil", "", null, undefined])(
    "falls back for %s",
    (value) => {
      expect(safeRedirectPath(value)).toBe("/dashboard");
    },
  );
});

describe("formatting helpers", () => {
  it("formats dates in UTC and handles invalid input", () => {
    expect(formatDate(new Date("2026-03-05T23:30:00Z"))).toBe("Mar 5, 2026");
    expect(formatDate("not-a-date")).toBe("—");
    expect(formatDate(null)).toBe("—");
  });

  it("builds initials and truncates safely", () => {
    expect(getInitials("Mira Sol")).toBe("MS");
    expect(getInitials("   ")).toBe("?");
    expect(truncate("a".repeat(10), 5)).toHaveLength(5);
    expect(wordCount("  one two   three ")).toBe(3);
    expect(pluralize(1, "scene")).toBe("scene");
    expect(pluralize(2, "scene")).toBe("scenes");
    expect(clamp(12, 3, 10)).toBe(10);
  });

  it("starts the month at UTC midnight", () => {
    const start = startOfMonth(new Date("2026-12-01T18:30:00Z"));
    expect(start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("RateLimiter", () => {
  it("blocks after the limit and recovers after the window", () => {
    let now = 1_000;
    const limiter = new RateLimiter({ limit: 2, windowMs: 1_000, now: () => now });

    expect(limiter.consume("ip").allowed).toBe(true);
    expect(limiter.consume("ip").allowed).toBe(true);
    const blocked = limiter.consume("ip");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(1_000);

    now += 1_001;
    expect(limiter.consume("ip").allowed).toBe(true);
  });

  it("tracks keys independently", () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: 1_000, now: () => 0 });
    expect(limiter.consume("a").allowed).toBe(true);
    expect(limiter.consume("b").allowed).toBe(true);
    expect(limiter.consume("a").allowed).toBe(false);
  });

  it("reads the first forwarded IP and formats retry windows", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.4, 10.0.0.1" });
    expect(getClientIp(headers)).toBe("203.0.113.4");
    expect(getClientIp(new Headers())).toBe("unknown");
    expect(formatRetryAfter(90_000)).toBe("2 minutes");
  });
});
