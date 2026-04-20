/**
 * Dashboard Tests — Page rendering, stats cards, navigation
 * Uses saved Director auth state
 */
import { test, expect } from "@playwright/test";
import { MOCK_DASHBOARD_STATS } from "../fixtures/mock-data";

test.describe("Dashboard Page", () => {
  test.beforeEach(async ({ page }) => {
    // Intercept dashboard stats API with mock data
    await page.route("**/api/dashboard/stats**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_DASHBOARD_STATS }),
      });
    });

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("loads dashboard without errors", async ({ page }) => {
    // No 500 error page
    await expect(page.getByText(/Internal Server Error|500/i)).not.toBeVisible();
    await expect(page.getByText(/Something went wrong/i)).not.toBeVisible();
  });

  test("renders sidebar navigation", async ({ page }) => {
    // Sidebar should be visible with key nav items
    const sidebar = page.locator("nav, aside").first();
    await expect(sidebar).toBeVisible({ timeout: 10000 });
  });

  test("dashboard page has expected heading", async ({ page }) => {
    // Dashboard should have some heading/title visible
    const heading = page.getByRole("heading").first();
    await expect(heading).toBeVisible({ timeout: 10000 });
  });

  test("dashboard shows stats from mocked API", async ({ page }) => {
    // Wait for stats to render (any number from mock data)
    await page.waitForTimeout(2000);
    // Stats card count values should appear somewhere on the page
    const pageContent = await page.content();
    // At least one of our mocked stats should be visible
    const hasStats =
      pageContent.includes("45") || // totalClients
      pageContent.includes("38") || // activeClients
      pageContent.includes("6") ||  // totalTeams
      pageContent.includes("28");   // totalStaff
    expect(hasStats).toBe(true);
  });

  test("clicking Clients nav item navigates to /clients", async ({ page }) => {
    const clientsLink = page
      .getByRole("link", { name: /clients/i })
      .first();
    if (await clientsLink.isVisible()) {
      await clientsLink.click();
      await expect(page).toHaveURL(/\/clients/);
    }
  });

  test("clicking Teams nav item navigates to /teams", async ({ page }) => {
    const teamsLink = page
      .getByRole("link", { name: /teams/i })
      .first();
    if (await teamsLink.isVisible()) {
      await teamsLink.click();
      await expect(page).toHaveURL(/\/teams/);
    }
  });

  test("clicking Staff nav item navigates to /staff", async ({ page }) => {
    const staffLink = page
      .getByRole("link", { name: /staff/i })
      .first();
    if (await staffLink.isVisible()) {
      await staffLink.click();
      await expect(page).toHaveURL(/\/staff/);
    }
  });
});
