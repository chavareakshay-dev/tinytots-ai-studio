import { expect, test } from "@playwright/test";
import { uniqueEmail } from "./constants";
import { register } from "./helpers";

test.describe("account recovery", () => {
  test("requests a development reset link, sets a new password and signs in", async ({
    page,
  }) => {
    const email = uniqueEmail("recovery");

    // Create the account through the real UI.
    await register(page, email, "Recovery Tester");

    // Request a reset link while signed out.
    await page.context().clearCookies();
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();

    await expect(page.getByText("Request received")).toBeVisible();
    await expect(page.getByText(/Development mode — no email provider/)).toBeVisible();

    const resetLink = page.getByRole("link", { name: /reset-password\?token=/ });
    const href = await resetLink.getAttribute("href");
    expect(href).toBeTruthy();

    await page.goto(href!);
    const newPassword = "recovered-story-2";
    await page.getByLabel("New password", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirm new password").fill(newPassword);
    await page.getByRole("button", { name: "Set new password" }).click();

    await expect(page).toHaveURL(/\/login\?reset=success/);
    await expect(page.getByText("Password updated. Sign in with your new password.")).toBeVisible();

    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();

    // The reset link is single-use. Skip this extra request on the narrow
    // project so the per-IP reset rate limit is not consumed twice per run.
    if ((page.viewportSize()?.width ?? 0) < 640) return;
    await page.context().clearCookies();
    await page.goto(href!);
    await page.getByLabel("New password", { exact: true }).fill("another-password-3");
    await page.getByLabel("Confirm new password").fill("another-password-3");
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page.getByText(/invalid or has expired/i)).toBeVisible();
  });
});
