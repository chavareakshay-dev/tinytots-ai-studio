import { expect, test } from "@playwright/test";
import { uniqueEmail } from "./constants";
import { register } from "./helpers";

test.describe("characters & images", () => {
  test("add a character, cast it in a scene and generate a labelled mock image", async ({
    page,
  }) => {
    await register(page, uniqueEmail("phase3"));

    await page.goto("/dashboard/projects?new=1");
    const createDialog = page.getByRole("dialog");
    await createDialog.getByLabel("Title").fill(`Cast Story ${Date.now()}`);
    await createDialog.getByRole("button", { name: "Create project" }).click();
    await expect(page).toHaveURL(/\/dashboard\/projects\/[a-z0-9]+/);

    // A scene is required before an image can be generated.
    await page.getByRole("button", { name: "Add scene" }).click();
    await expect(page.getByText("Scene added")).toBeVisible();
    await expect(page.getByLabel("Scene 1 title")).toBeVisible();

    // Create a reusable character with an appearance note.
    await page.getByRole("button", { name: "Add character" }).click();
    const characterDialog = page.getByRole("dialog");
    await characterDialog.getByLabel("Name").fill("Milo the fox");
    await characterDialog.getByLabel("Description").fill("A curious young fox.");
    await characterDialog.getByLabel("Appearance").fill("Orange fur, oversized green scarf.");
    await characterDialog.getByRole("button", { name: "Add character" }).click();
    await expect(page.getByText("Milo the fox").first()).toBeVisible();

    // Assign the character to the scene through the cast chips.
    const castChip = page.getByRole("button", { name: "Milo the fox", exact: true });
    await expect(castChip).toHaveAttribute("aria-pressed", "false");
    await castChip.click();
    await expect(castChip).toHaveAttribute("aria-pressed", "true");

    // Generate the first scene image through the mock provider.
    await page.getByRole("button", { name: "Generate", exact: true }).click();
    const imageDialog = page.getByRole("dialog");
    await expect(imageDialog.getByText(/labelled placeholders/i)).toBeVisible();
    await imageDialog.getByRole("button", { name: "Generate images" }).click();
    await expect(page.getByText(/Generated 2 images/)).toBeVisible();
    await expect(page.getByText("MOCK").first()).toBeVisible();

    // Reload proves the cast, selection and image history are persisted.
    await page.reload();
    await expect(page.getByText("Milo the fox").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Milo the fox", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: /Regenerate/ })).toBeVisible();
    await expect(page.getByText("MOCK").first()).toBeVisible();

    // The studio-wide galleries list the new cast member and image.
    await page.goto("/dashboard/characters");
    await expect(page.getByText("Milo the fox").first()).toBeVisible();

    await page.goto("/dashboard/images");
    await expect(page.getByText("MOCK").first()).toBeVisible();
  });
});
