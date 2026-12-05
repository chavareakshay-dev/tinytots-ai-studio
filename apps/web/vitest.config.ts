import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Unit and integration tests run against a disposable SQLite file
 * (`prisma/test.db`) created by the global setup. The development database is
 * never used or modified.
 */
export default defineConfig({
  // Keep test discovery relative to apps/web even when the CLI runs from the repo root.
  root: fileURLToPath(new URL(".", import.meta.url)),
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globalSetup: ["./vitest.global-setup.ts"],
    env: {
      DATABASE_URL: "file:./test.db",
      NODE_ENV: "test",
      APP_URL: "http://localhost:3000",
      AUTH_SESSION_TTL_DAYS: "7",
      AUTH_DEV_RETURN_RESET_LINK: "false",
      AUTH_PASSWORD_ROUNDS: "10",
      AI_SCRIPT_PROVIDER: "mock",
      AI_IMAGE_PROVIDER: "mock",
      AI_VIDEO_PROVIDER: "mock",
      AI_VOICE_PROVIDER: "mock",
      AI_PROVIDER_TIMEOUT_MS: "5000",
      STORAGE_DIR: "./.test-storage",
    },
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Tests share one SQLite file; serial files avoid cross-test interference.
    fileParallelism: false,
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@tinytots/shared": fileURLToPath(
        new URL("../../packages/shared/src/index.ts", import.meta.url),
      ),
      "@tinytots/validation": fileURLToPath(
        new URL("../../packages/validation/src/index.ts", import.meta.url),
      ),
      "@tinytots/database": fileURLToPath(
        new URL("../../packages/database/src/index.ts", import.meta.url),
      ),
      "@tinytots/ai-core": fileURLToPath(
        new URL("../../packages/ai-core/src/index.ts", import.meta.url),
      ),
      "@tinytots/video-engine/worker": fileURLToPath(
        new URL("../../packages/video-engine/src/worker.ts", import.meta.url),
      ),
      "@tinytots/video-engine": fileURLToPath(
        new URL("../../packages/video-engine/src/index.ts", import.meta.url),
      ),
    },
  },
});
