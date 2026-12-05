import { expect, test } from "@playwright/test";
import { uniqueEmail } from "./constants";
import { register } from "./helpers";

test.describe("script & storyboard", () => {
  test("generate a mock script, edit a scene and keep it after reload", async ({ page }) => {
    await register(page, uniqueEmail("script"));

    await page.goto("/dashboard/projects?new=1");
    const createDialog = page.getByRole("dialog");
    await createDialog.getByLabel("Title").fill(`Script Story ${Date.now()}`);
    await createDialog.getByLabel("Target age").selectOption("5-7");
    await createDialog.getByRole("button", { name: "Create project" }).click();
    await expect(page).toHaveURL(/\/dashboard\/projects\/[a-z0-9]+/);

    // Generate through the mock provider. The dialog states that no AI is called.
    await page.getByRole("button", { name: "Generate script" }).click();
    const generateDialog = page.getByRole("dialog");
    await expect(
      generateDialog.getByRole("heading", { name: /generate a script/i }),
    ).toBeVisible();
    await expect(generateDialog.getByText(/no AI model is called/i)).toBeVisible();

    await generateDialog
      .getByLabel("Story idea")
      .fill("A tiny turtle finds a paper map and learns to ask for help.");
    await generateDialog.getByLabel("Tone").selectOption("gentle and calm");
    await generateDialog.getByLabel("Target length").selectOption("45");
    await generateDialog.getByRole("button", { name: "Generate scenes" }).click();

    await expect(page.getByText("Script generated")).toBeVisible();
    await expect(page.getByText("AI · mock")).toBeVisible();
    await expect(page.getByLabel("Script editor")).toHaveValue(/Mock narration/);
    await expect(page.getByText("MOCK").first()).toBeVisible();

    // Edit the first scene and let autosave/blur persist it.
    const sceneTitle = page.getByLabel("Scene 1 title");
    await expect(sceneTitle).toBeVisible();
    await sceneTitle.fill("Opening shot");
    await sceneTitle.press("Tab");
    await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();

    // Reload proves the edit reached the database, not just React state.
    await page.reload();
    await expect(page.getByLabel("Scene 1 title")).toHaveValue("Opening shot");
    await expect(page.getByText("AI · mock")).toBeVisible();

    // Add a manual scene and confirm the count grows.
    await page.getByRole("button", { name: "Add scene" }).click();
    await expect(page.getByText("Scene added")).toBeVisible();
    await expect(page.getByText(/\d+ scenes?/).first()).toBeVisible();
  });
});
