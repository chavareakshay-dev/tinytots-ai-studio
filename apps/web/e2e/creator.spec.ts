import { expect, test } from "@playwright/test";
import { ADMIN, uniqueEmail } from "./constants";
import { register, signIn } from "./helpers";

test.describe("creator journey", () => {
  test("register, create, edit, duplicate and delete a project", async ({ page }) => {
    const email = uniqueEmail("journey");
    await register(page, email);

    await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
    await expect(page.getByText("Phase 5 · Render & export")).toBeVisible();

    // Empty state is honest: no fabricated projects or videos.
    await expect(page.getByText("No projects yet")).toBeVisible();

    // Create through the dashboard CTA and the dialog.
    await page.getByRole("link", { name: "New project" }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/projects\?new=1/);

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Create a project" })).toBeVisible();
    const title = `E2E Story ${Date.now()}`;
    await dialog.getByLabel("Title").fill(title);
    await dialog.getByLabel("Description").fill("A story created by the Playwright suite.");
    await dialog.getByLabel("Target age").selectOption("5-7");
    await dialog.getByRole("button", { name: "Create project" }).click();

    await expect(page).toHaveURL(/\/dashboard\/projects\/[a-z0-9]+/);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Draft").first()).toBeVisible();

    // Edit the project settings.
    const renamed = `${title} (edited)`;
    await page.getByLabel("Title").fill(renamed);
    await page.getByLabel("Status").selectOption("IN_PROGRESS");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Project details saved.").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: renamed })).toBeVisible();

    // Duplicate creates a second draft.
    await page.getByRole("button", { name: "Duplicate" }).click();
    await expect(page.getByText("Project duplicated as a new draft.")).toBeVisible();
    await page.getByRole("link", { name: "All projects" }).click();
    await expect(page.getByText(renamed, { exact: true })).toBeVisible();
    await expect(page.getByText(`${renamed} (copy)`, { exact: true })).toBeVisible();

    // Delete the original (soft delete) and return to the list.
    await page.getByRole("link", { name: renamed, exact: true }).click();
    await page.getByRole("button", { name: "Delete" }).first().click();
    const confirm = page.getByRole("dialog");
    await expect(confirm.getByRole("heading", { name: new RegExp(`Delete .*${title.slice(-4)}`) })).toBeVisible();
    await confirm.getByRole("button", { name: "Delete project" }).click();

    await expect(page).toHaveURL(/\/dashboard\/projects$/);
    await expect(page.getByText(renamed, { exact: true })).toHaveCount(0);
    await expect(page.getByText(`${renamed} (copy)`, { exact: true })).toBeVisible();
  });

  test("admin can open user management while creators are redirected", async ({ browser }) => {
    // Admin context (seeded account).
    const adminPage = await browser.newPage();
    await signIn(adminPage, ADMIN.email, ADMIN.password);
    await adminPage.goto("/dashboard/admin");
    await expect(adminPage.getByRole("heading", { name: /users/i })).toBeVisible();
    await expect(adminPage.getByText("Admin only")).toBeVisible();
    await expect(adminPage.locator("table").getByText(ADMIN.email)).toBeVisible();
    await adminPage.context().close();

    // Regular creator context.
    const creatorPage = await browser.newPage();
    await register(creatorPage, uniqueEmail("no-admin"));
    await creatorPage.goto("/dashboard/admin");
    await expect(creatorPage).toHaveURL(/\/dashboard\?reason=forbidden/);
    await expect(creatorPage.getByText("Administrator access required")).toBeVisible();
    await creatorPage.context().close();
  });
});

test.describe("responsive shell", () => {
  test("mobile navigation opens and reaches projects", async ({ page }) => {
    test.skip(
      (page.viewportSize()?.width ?? 0) > 640,
      "Mobile-only navigation check runs in the mobile project.",
    );

    await register(page, uniqueEmail("mobile"));
    await page.getByRole("button", { name: "Open navigation" }).click();

    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("link", { name: /projects/i })).toBeVisible();
    await sheet.getByRole("link", { name: /projects/i }).click();

    await expect(page).toHaveURL(/\/dashboard\/projects$/);
    await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  });
});
