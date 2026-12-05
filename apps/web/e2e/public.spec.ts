import { expect, test } from "@playwright/test";

test.describe("public site", () => {
  test("landing page explains the phase and shows real provider state", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: /turn your ideas into animated stories/i }),
    ).toBeVisible();
    await expect(page.getByText("Phase 5 · Render & export ready")).toBeVisible();
    await expect(page.getByText("Mock providers are available immediately")).toBeVisible();

    // The provider matrix is generated from the server environment.
    const providers = page.locator("#providers li");
    await expect(providers.first()).toBeVisible();
    await expect(providers.filter({ hasText: "Mock Script Provider" })).toHaveCount(1);
    await expect(providers.filter({ hasText: "Google Gemini" })).toHaveCount(1);
    await expect(page.getByText("Not configured").first()).toBeVisible();
  });

  test("health endpoint reports the database and mock providers", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);

    const body = (await response.json()).data;
    expect(body).toMatchObject({
      status: "ok",
      phase: 5,
      checks: { database: { ok: true, provider: "sqlite" } },
    });
    expect(body.checks.providers.mocksAvailable).toBe(4);
  });

  test("manifest and service worker are served", async ({ request }) => {
    const manifest = await request.get("/manifest.webmanifest");
    expect(manifest.ok()).toBe(true);
    expect(await manifest.json()).toMatchObject({
      name: "TinyTots AI Studio",
      start_url: "/dashboard",
    });

    const worker = await request.get("/sw.js");
    expect(worker.ok()).toBe(true);
    expect(await worker.text()).toContain("tinytots-shell");
  });

  test("dashboard redirects anonymous visitors to sign in", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?.*reason=auth/);
    await expect(page.getByRole("heading", { name: /sign in to your studio/i })).toBeVisible();
    await expect(page.getByText("Please sign in to continue.")).toBeVisible();
  });

  test("invalid credentials show a generic error, not which field failed", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("nobody@example.test");
    await page.getByLabel("Password", { exact: true }).fill("wrong-password-1");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});
