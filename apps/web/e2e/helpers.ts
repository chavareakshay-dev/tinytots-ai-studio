import { expect, type Page } from "@playwright/test";
import { NEW_USER_PASSWORD } from "./constants";

/**
 * Rate limits are per client IP. The whole E2E suite talks to one server from
 * 127.0.0.1, so registrations would otherwise share a single bucket and trip
 * the real 5-per-hour sign-up limit. Each registration is given its own
 * simulated client IP, which is what a group of distinct users would look like
 * behind a trusted proxy. The application code is not bypassed.
 */
async function assignDistinctClientIp(page: Page): Promise<void> {
  const octet = () => Math.floor(Math.random() * 254) + 1;
  await page.setExtraHTTPHeaders({
    "x-forwarded-for": `10.${octet()}.${octet()}.${octet()}`,
  });
}

export async function register(
  page: Page,
  email: string,
  name = "E2E Creator",
): Promise<void> {
  await assignDistinctClientIp(page);
  await page.goto("/register");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(NEW_USER_PASSWORD);
  await page.getByLabel("Confirm password").fill(NEW_USER_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

export async function signIn(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}
