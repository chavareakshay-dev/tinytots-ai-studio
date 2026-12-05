import { expect, test } from "@playwright/test";
import { ADMIN, uniqueEmail } from "./constants";
import { register, signIn } from "./helpers";

test.describe("billing & plans", () => {
  test("user opens the plan and usage page", async ({ page }) => {
    await signIn(page, ADMIN.email, ADMIN.password);
    await page.goto("/dashboard/billing");

    await expect(page.getByRole("heading", { name: /plan & usage/i })).toBeVisible();
    await expect(page.getByText("self-hosted").first()).toBeVisible();
    await expect(page.getByText("Usage this month").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /current plan/i }).first()).toBeVisible();
  });

  test("creator sees the same plan page after signing up", async ({ page }) => {
    const email = uniqueEmail("billing");
    await register(page, email, "Billing Tester");
    await page.goto("/dashboard/billing");

    await expect(page.getByRole("heading", { name: /plan & usage/i })).toBeVisible();
    await expect(page.getByText("Free").first()).toBeVisible();
  });
});
