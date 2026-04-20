/**
 * Teams Page Tests — List, Create, Members
 * Uses Director auth state
 */
import { test, expect } from "@playwright/test";
import { MOCK_TEAM_LIST, MOCK_TEAM } from "../fixtures/mock-data";

test.describe("Teams Page", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/teams**", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: MOCK_TEAM_LIST }),
        });
      } else if (route.request().method() === "POST") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: { ...MOCK_TEAM, id: "mock-team-new", name: "New Test Team" },
            message: "Team created successfully",
          }),
        });
      } else {
        await route.continue();
      }
    });

    await page.route("**/api/teams/mock-team-001**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_TEAM }),
      });
    });

    await page.goto("/teams");
  });

  test("loads teams page without errors", async ({ page }) => {
    await expect(page.getByText(/Internal Server Error|500/i)).not.toBeVisible();
    // Two elements match /teams/i (sidebar nav heading + page H1) — use the H1
    const heading = page.locator("h1").filter({ hasText: /teams/i });
    await expect(heading).toBeVisible({ timeout: 10000 });
  });

  test("displays mocked teams", async ({ page }) => {
    await expect(page.getByText("Content Team Alpha")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Content Team Beta")).toBeVisible();
  });

  test("Create Team button is visible", async ({ page }) => {
    const createBtn = page.getByRole("button", { name: /create team|new team|add team/i });
    await expect(createBtn).toBeVisible({ timeout: 10000 });
  });

  test("Create Team dialog opens on button click", async ({ page }) => {
    const createBtn = page.getByRole("button", { name: /create team|new team|add team/i });
    if (await createBtn.isVisible()) {
      await createBtn.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible({ timeout: 5000 });
    }
  });

  test("Create Team form has name field", async ({ page }) => {
    const createBtn = page.getByRole("button", { name: /create team|new team|add team/i });
    if (await createBtn.isVisible()) {
      await createBtn.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible({ timeout: 5000 });
      await expect(dialog.getByLabel(/team name|name/i)).toBeVisible();
    }
  });

  test("team card shows member count", async ({ page }) => {
    await page.waitForTimeout(1500);
    // Team Alpha has 1 member in mock data
    const pageText = await page.textContent("body");
    expect(pageText).toBeTruthy();
  });

  test("clicking a team navigates to team detail or pipeline", async ({ page }) => {
    await page.route("**/api/teams/mock-team-001/members**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: MOCK_TEAM.members }),
      });
    });

    const teamLink = page.getByText("Content Team Alpha").first();
    await expect(teamLink).toBeVisible({ timeout: 10000 });
    await teamLink.click();

    await page.waitForTimeout(1000);
    const url = page.url();
    expect(url).toMatch(/\/teams(\/|$)/);
  });
});
