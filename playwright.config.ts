import { defineConfig, devices } from "@playwright/test";

/**
 * Wynza ERP - Playwright Configuration
 * Covers: Frontend E2E tests + Backend API tests (with mocks)
 */
export default defineConfig({
  testDir: "./tests",
  fullyParallel: false, // Sequential - avoids port/session conflicts
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 1 : 2,
  reporter: [
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ["json", { outputFile: "playwright-report/results.json" }],
    ["list"],
  ],
  use: {
    baseURL: process.env.BASE_URL || "http://localhost:3001",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "on-first-retry",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    // ── Setup: authenticate and store session state ──────────────────
    {
      name: "setup",
      testMatch: "**/auth.setup.ts",
    },

    // ── Frontend E2E tests (require auth) ───────────────────────────
    {
      name: "frontend",
      testMatch: "**/e2e/**/*.spec.ts",
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "tests/.auth/director.json",
      },
    },

    // ── API tests (no browser needed) ───────────────────────────────
    {
      name: "api",
      testMatch: "**/api/**/*.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        extraHTTPHeaders: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
      },
    },
  ],

  // Reuse already-running dev server (port 3001)
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3001",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
