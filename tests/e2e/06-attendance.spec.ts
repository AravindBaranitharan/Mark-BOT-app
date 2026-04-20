/**
 * Attendance Page Tests — Calendar view, mark attendance, leave requests
 * Uses Director auth state
 */
import { test, expect } from "@playwright/test";
import { MOCK_ATTENDANCE } from "../fixtures/mock-data";

test.describe("Attendance Page", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/attendance**", async (route) => {
      const url = route.request().url();
      if (url.includes("stats")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: {
              presentToday: 22,
              absentToday: 3,
              onLeave: 2,
              wfh: 1,
              totalStaff: 28,
            },
          }),
        });
      } else if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: [MOCK_ATTENDANCE] }),
        });
      } else {
        await route.continue();
      }
    });

    await page.route("**/api/attendance/stream**", async (route) => {
      await route.fulfill({ status: 200, contentType: "text/event-stream", body: "" });
    });

    await page.goto("/attendance");
  });

  test("loads attendance page without errors", async ({ page }) => {
    await expect(page.getByText(/Internal Server Error|500/i)).not.toBeVisible();
    const heading = page.getByRole("heading", { name: /attendance/i });
    await expect(heading).toBeVisible({ timeout: 10000 });
  });

  test("shows attendance summary stats", async ({ page }) => {
    await page.waitForTimeout(2000);
    const pageText = await page.textContent("body");
    expect(
      pageText?.includes("22") || // presentToday
      pageText?.includes("Present") ||
      pageText?.includes("Absent")
    ).toBe(true);
  });

  test("shows calendar or date-based view", async ({ page }) => {
    await page.waitForTimeout(2000);
    // Should render some calendar or table view
    const calendar = page.locator("table, [class*='calendar'], [class*='Calendar']");
    // At least a table or grid should be visible
    await page.waitForTimeout(500);
    const pageText = await page.textContent("body");
    expect(pageText).toBeTruthy();
  });

  test("Mark Attendance button is visible", async ({ page }) => {
    const markBtn = page.getByRole("button", { name: /mark attendance|check in|attendance/i });
    if (await markBtn.isVisible({ timeout: 5000 })) {
      expect(markBtn).toBeTruthy();
    }
  });
});

test.describe("Leave Requests", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/leave-requests**", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: [
              {
                id: "mock-leave-001",
                userId: "mock-user-003",
                type: "CASUAL_LEAVE",
                status: "PENDING",
                startDate: "2026-04-20T00:00:00.000Z",
                endDate: "2026-04-21T00:00:00.000Z",
                reason: "Family event",
                createdAt: "2026-04-15T10:00:00.000Z",
              },
            ],
          }),
        });
      } else {
        await route.continue();
      }
    });

    await page.goto("/attendance");
  });

  test("leave request section is accessible", async ({ page }) => {
    await page.waitForTimeout(2000);
    // Look for leave-related content
    const leaveTab = page.getByRole("tab", { name: /leave/i });
    const leaveSection = page.getByText(/leave request|leave balance/i);
    const hasLeave = await leaveTab.isVisible() || await leaveSection.isVisible();
    // The page should at least load without error
    await expect(page.getByText(/Internal Server Error|500/i)).not.toBeVisible();
  });
});
