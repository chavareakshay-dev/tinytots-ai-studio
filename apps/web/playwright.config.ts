import { defineConfig, devices } from "@playwright/test";

// Playwright loads this config as CommonJS (apps/web has no "type": "module"),
// so __dirname is available and points at apps/web.
const appDir = __dirname;

const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@tinytots.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "e2e-admin-password-1";

/**
 * Playwright E2E configuration.
 *
 * A throwaway SQLite database (`prisma/e2e.db`) is rebuilt and seeded before
 * the dev server starts, so tests never read or write the development data.
 * Run `npx playwright install chromium` once to download the browser.
 */
export default defineConfig({
  testDir: "./e2e",
  // Dev-mode pages compile on first hit; 60s keeps cold compiles from
  // masquerading as product failures without hiding real regressions.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    cwd: appDir,
    command:
      "npx prisma db push --schema=../../prisma/schema.prisma --skip-generate --force-reset && npx tsx ../../prisma/seed.ts && npx next dev --port " +
      PORT,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      DATABASE_URL: "file:./e2e.db",
      APP_URL: BASE_URL,
      AUTH_SESSION_TTL_DAYS: "7",
      AUTH_PASSWORD_ROUNDS: "10",
      AUTH_DEV_RETURN_RESET_LINK: "true",
      SEED_ADMIN_EMAIL: ADMIN_EMAIL,
      SEED_ADMIN_PASSWORD: ADMIN_PASSWORD,
      SEED_ADMIN_NAME: "E2E Admin",
      SEED_DEMO_EMAIL: "",
      SEED_DEMO_PASSWORD: "",
      AI_SCRIPT_PROVIDER: "mock",
      AI_IMAGE_PROVIDER: "mock",
      AI_VIDEO_PROVIDER: "mock",
      AI_VOICE_PROVIDER: "mock",
      STORAGE_DIR: "./.e2e-storage",
      // The inline worker is the local/E2E convenience path. Production uses
      // `npm run worker`. FFmpeg paths are optional; when absent the render
      // test exercises the honest failure path instead of faking success.
      WORKER_INLINE: "true",
      FFMPEG_PATH: process.env.FFMPEG_PATH ?? "ffmpeg",
      FFPROBE_PATH: process.env.FFPROBE_PATH ?? "ffprobe",
    },
  },
});
