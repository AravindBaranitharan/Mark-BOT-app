/**
 * Navigation & Routing Tests — Protected routes, redirects, 404
 * Uses Director auth state
 */
import { test, expect } from "@playwright/test";

test.describe("Navigation", () => {
  test("root / redirects to /dashboard for Director", async ({ page }) => {
    await page.goto("/");
    // Next.js middleware redirect can take time on first load — allow 30s
    await page.waitForURL(/\/(dashboard|teams)/, { timeout: 30000 });
    expect(page.url()).toMatch(/\/(dashboard|teams)/);
  });

  test("navigates to /analytics page", async ({ page }) => {
    await page.route("**/api/dashboard/stats**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: {} }),
      });
    });
    await page.goto("/analytics");
    await expect(page.getByText(/Internal Server Error|500/i)).not.toBeVisible();
    await expect(page).toHaveURL(/\/analytics/);
  });

  test("navigates to /calendar page", async ({ page }) => {
    await page.route("**/api/calendar**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [] }),
      });
    });
    await page.goto("/calendar");
    await expect(page).toHaveURL(/\/calendar/);
    await expect(page.getByText(/Internal Server Error|500/i)).not.toBeVisible();
  });

  test("navigates to /invoicing page", async ({ page }) => {
    await page.goto("/invoicing");
    await expect(page).toHaveURL(/\/invoicing/);
    await expect(page.getByText(/Internal Server Error|500/i)).not.toBeVisible();
  });

  test("navigates to /settings page", async ({ page }) => {
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByText(/Internal Server Error|500/i)).not.toBeVisible();
  });

  test("navigates to /logs page", async ({ page }) => {
    await page.route("**/api/activity-logs**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [] }),
      });
    });
    await page.goto("/logs");
    await expect(page).toHaveURL(/\/logs/);
    await expect(page.getByText(/Internal Server Error|500/i)).not.toBeVisible();
  });

  test("unauthenticated /dashboard access redirects to login", async ({ page }) => {
    // Use a fresh context with no auth
    await page.context().clearCookies();
    await page.goto("/dashboard");
    await page.waitForURL(/\/auth\/login/, { timeout: 15000 });
    expect(page.url()).toContain("/auth/login");
  });
});

test.describe("Page Not Found", () => {
  test("non-existent route shows 404 or redirects", async ({ page }) => {
    const response = await page.goto("/this-page-does-not-exist-xyz");
    // Either a 404 status or a redirect
    const status = response?.status();
    expect(status === 404 || (status && status < 400)).toBe(true);
  });
});
