import { expect, test } from "@playwright/test";
import { uniqueEmail } from "./constants";
import { register } from "./helpers";

test.describe("render & export", () => {
  test("queue a render, wait for the worker and download the MP4", async ({ page, request }) => {
    await register(page, uniqueEmail("phase5"));

    const health = await request.get("/api/health");
    const healthBody = (await health.json()) as {
      data: { checks: { videoEngine: { ready: boolean } } };
    };
    const engineReady = healthBody.data.checks.videoEngine.ready;

    await page.goto("/dashboard/projects?new=1");
    const createDialog = page.getByRole("dialog");
    await createDialog.getByLabel("Title").fill(`Render Story ${Date.now()}`);
    await createDialog.getByRole("button", { name: "Create project" }).click();
    await expect(page).toHaveURL(/\/dashboard\/projects\/[a-z0-9]+/);

    await page.getByRole("button", { name: "Add scene" }).click();
    await expect(page.getByLabel("Scene 1 title")).toBeVisible();
    await page
      .getByLabel("Narration")
      .fill("Once upon a time, a small fox looked up at the quiet moon.");
    await page.getByRole("button", { name: "Save scene" }).click();
    await expect(page.getByText("Saved").first()).toBeVisible();

    // Narration and music make the render exercise both audio paths.
    await page.getByRole("button", { name: "Generate narration" }).click();
    await expect(page.getByText("Narration ready")).toBeVisible();
    await page.getByRole("button", { name: "Add Starlight Lullaby" }).click();
    await expect(page.getByText("Track added")).toBeVisible();

    await page.getByRole("button", { name: "Queue render" }).click();
    await expect(page.getByText("Render queued").first()).toBeVisible();

    const renderSection = page.locator("#render");
    if (engineReady) {
      await expect(renderSection.getByText("Ready", { exact: true })).toBeVisible({
        timeout: 90_000,
      });
      const download = renderSection.getByRole("link", { name: "Download MP4" });
      await expect(download).toBeVisible();

      const href = await download.getAttribute("href");
      expect(href).toMatch(/^\/api\/media\/render\//);
      const file = await page.request.get(href!);
      expect(file.status()).toBe(200);
      expect(file.headers()["content-type"]).toContain("video/mp4");
      const bytes = await file.body();
      expect(bytes.length).toBeGreaterThan(1_000);
      expect(bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
    } else {
      await expect(renderSection.getByText("Failed", { exact: true })).toBeVisible({
        timeout: 60_000,
      });
      // The engine-status Alert above also says "FFmpeg is not available yet";
      // anchoring on the parenthesis keeps this locator on the job's error text.
      await expect(renderSection.getByText(/FFmpeg is not available \(/)).toBeVisible();
      await expect(renderSection.getByRole("link", { name: "Download MP4" })).toHaveCount(0);
    }

    await page.goto("/dashboard/renders");
    await expect(page.getByRole("heading", { name: "Renders", exact: true })).toBeVisible();
    await expect(page.getByText(engineReady ? "Ready" : "Failed").first()).toBeVisible();
  });
});
