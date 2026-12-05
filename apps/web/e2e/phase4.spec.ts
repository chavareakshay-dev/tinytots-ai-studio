import { expect, test } from "@playwright/test";
import { uniqueEmail } from "./constants";
import { register } from "./helpers";

test.describe("audio, narration & animation", () => {
  test("voice a scene, add a track, plan motion and preview the timeline", async ({ page }) => {
    await register(page, uniqueEmail("phase4"));

    await page.goto("/dashboard/projects?new=1");
    const createDialog = page.getByRole("dialog");
    await createDialog.getByLabel("Title").fill(`Sound Story ${Date.now()}`);
    await createDialog.getByRole("button", { name: "Create project" }).click();
    await expect(page).toHaveURL(/\/dashboard\/projects\/[a-z0-9]+/);

    // A scene with narration is required before a take can be generated.
    await page.getByRole("button", { name: "Add scene" }).click();
    await expect(page.getByLabel("Scene 1 title")).toBeVisible();
    await page.getByLabel("Narration").fill("Once upon a time, a small fox looked up at the moon.");
    await page.getByRole("button", { name: "Save scene" }).click();
    await expect(page.getByText("Saved").first()).toBeVisible();

    // Cast a character with its own mock voice.
    await page.getByRole("button", { name: "Add character" }).click();
    const characterDialog = page.getByRole("dialog");
    await characterDialog.getByLabel("Name").fill("Milo the fox");
    await characterDialog.getByLabel("Description").fill("A curious young fox.");
    await characterDialog.getByLabel("Voice").selectOption("mock-calm");
    await characterDialog.getByRole("button", { name: "Add character" }).click();
    await expect(page.getByText("Milo the fox").first()).toBeVisible();

    const castChip = page.getByRole("button", { name: "Milo the fox", exact: true });
    await castChip.click();
    await expect(castChip).toHaveAttribute("aria-pressed", "true");

    // Generate the labelled mock narration tone.
    await page.getByRole("button", { name: "Generate narration" }).click();
    await expect(page.getByText("Narration ready")).toBeVisible();
    await expect(page.getByText("Mock tone").first()).toBeVisible();
    await expect(page.locator('audio[src^="/api/media/voiceover/"]')).toHaveCount(1);

    // Add an original local music track.
    await page.getByRole("button", { name: "Add Starlight Lullaby" }).click();
    await expect(page.getByText("Track added")).toBeVisible();
    await expect(page.locator('audio[src^="/api/media/audio/"]')).toHaveCount(1);

    // Record a clearly labelled mock motion plan.
    await page.getByRole("button", { name: "Plan motion" }).click();
    await expect(page.getByText("Mock motion plan saved", { exact: true })).toBeVisible();
    await expect(page.getByText(/Simulated plan only/)).toBeVisible();

    // The timeline preview shows the scene, its still state and narration.
    await page.getByRole("button", { name: "Preview" }).click();
    const previewDialog = page.getByRole("dialog");
    await expect(previewDialog.getByRole("heading", { name: /Scene 1/ })).toBeVisible();
    await expect(previewDialog.locator('audio[src^="/api/media/voiceover/"]')).toHaveCount(1);
    await previewDialog.getByRole("button", { name: "Close", exact: true }).click();

    // Reload proves narration, the track and the plan are persisted.
    await page.reload();
    await expect(page.locator('audio[src^="/api/media/voiceover/"]')).toHaveCount(1);
    await expect(page.getByText("Starlight Lullaby").first()).toBeVisible();
    await expect(page.getByText(/Simulated plan only/)).toBeVisible();

    // Studio-wide surfaces reflect the new work.
    await page.goto("/dashboard/voice");
    await expect(page.getByRole("heading", { name: "Voice", exact: true })).toBeVisible();
    await expect(page.getByText("Mock tone").first()).toBeVisible();

    await page.goto("/dashboard/editor");
    await expect(page.getByRole("heading", { name: "Timeline", exact: true })).toBeVisible();
    await expect(page.getByText(/motion plans/).first()).toBeVisible();
  });
});
