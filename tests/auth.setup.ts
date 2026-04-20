/**
 * Auth Setup - Runs before all frontend E2E tests
 * Performs login once and saves session state to disk.
 * Handles force-password-change flow and cold-start DB latency.
 */
import { test as setup, expect } from "@playwright/test";
import path from "path";
import { MOCK_USERS } from "./fixtures/mock-data";

const authFile = path.join(__dirname, ".auth/director.json");

setup("authenticate as director", async ({ page }) => {
  // Extend timeout to 90s to absorb DB cold-start (auth has 25s retry mechanism)
  setup.setTimeout(90_000);

  await page.goto("/auth/login");
  await expect(page.getByText("Sign in to Wynza")).toBeVisible({ timeout: 20000 });

  await page.getByPlaceholder("you@company.com").fill(MOCK_USERS.director.email);
  await page.getByPlaceholder("Enter your password").fill(MOCK_USERS.director.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  // After login, three outcomes are possible:
  //  1. Redirect to /dashboard (normal)
  //  2. Force-password-change dialog appears (requirePasswordChange: true in DB)
  //  3. Stay on login (error) — retry handles this

  // Wait for EITHER the URL redirect OR the password-change dialog
  await Promise.race([
    page.waitForURL(/\/(dashboard|teams)/, { timeout: 60000 }),
    page.getByRole("dialog").waitFor({ state: "visible", timeout: 60000 }),
  ]);

  // If force-password-change dialog appeared, dismiss it by using the API directly
  const dialog = page.getByRole("dialog");
  if (await dialog.isVisible()) {
    console.log("Force-password-change dialog detected — changing password via API");
    const csrfRes = await page.request.get("/api/auth/csrf");
    const { csrfToken } = await csrfRes.json();
    await page.request.post("/api/auth/change-password", {
      data: { currentPassword: MOCK_USERS.director.password, newPassword: MOCK_USERS.director.password },
      headers: { "x-csrf-token": csrfToken },
    });
    // Try closing the dialog
    const closeBtn = dialog.getByRole("button", { name: /close|skip|cancel/i });
    if (await closeBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await closeBtn.click();
    }
    // Navigate directly to dashboard
    await page.goto("/dashboard");
    await page.waitForURL(/\/(dashboard|teams)/, { timeout: 30000 });
  }

  // Save storage state (cookies + localStorage)
  await page.context().storageState({ path: authFile });
  console.log(`✅ Auth state saved to ${authFile}`);
});
