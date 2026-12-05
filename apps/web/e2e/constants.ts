/**
 * Must match the values passed to the web server in playwright.config.ts.
 * Override both sides with E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD.
 */
export const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "admin@tinytots.local",
  password: process.env.E2E_ADMIN_PASSWORD ?? "e2e-admin-password-1",
};

export function uniqueEmail(prefix = "creator"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.test`;
}

export const NEW_USER_PASSWORD = "playwright-story-1";
