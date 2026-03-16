# Testing Guide – How to Test This Application Properly

This guide explains how to add and run automated tests for the GOAT ERP Next.js app. It complements [phase-5-testing-observability.md](./phase-5-testing-observability.md), which defines the goals; here we focus on **how** to do it.

**Current state:** No test framework is installed (`package.json` has no Jest, Vitest, or Playwright). This doc describes a practical path from zero to a working test suite.

---

## 1. Test pyramid for this app

| Layer           | What to test                                                                                                    | Tools                     | Priority                             |
| --------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------ |
| **Unit**        | Pure functions: date helpers (`lib/utils`), role/validation helpers, `fetchJson` (with mocked `fetch`)          | Vitest                    | High – fast, no DB                   |
| **Integration** | API routes: auth + permission + mutation (e.g. PATCH daily-todos, POST attendance). Use test DB or Prisma mock. | Vitest + optional test DB | High – catches API bugs              |
| **E2E**         | Critical user flows: login → dashboard; open team → see weekly todos; create/complete a deadline                | Playwright (or Cypress)   | Medium – run in CI or before release |

Start with **unit tests for shared utils**, then **one or two API route tests**, then **one E2E flow** if you want.

---

## 2. Step 1 – Add Vitest (unit + integration)

### 2.1 Install and config

```bash
npm install -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom
```

- **vitest** – test runner (Vite-native, fast, ESM-friendly).
- **@vitejs/plugin-react** – so Vitest can compile JSX.
- **jsdom** – DOM environment for components that need `window`/`document`.
- **@testing-library/react** – for testing React components (optional at first; use once you test hooks or UI).

Create **`vitest.config.ts`** at the project root:

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node", // use "jsdom" for component tests
    include: [
      "src/**/*.{test,spec}.{ts,tsx}",
      "tests/**/*.{test,spec}.{ts,tsx}",
    ],
    exclude: ["node_modules", ".next"],
    globals: true,
    setupFiles: ["./tests/setup.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
```

- **environment: "node"** – for utils and API route tests (no DOM). Switch to **jsdom** in a separate config or per-file if you test components.
- **include** – tests live next to code (`src/**/*.test.ts`) or in a **`tests/`** folder.
- **setupFiles** – runs once before tests (e.g. env vars, global mocks).

Add script to **`package.json`**:

```json
"scripts": {
  "test": "vitest",
  "test:run": "vitest run"
}
```

- `npm run test` – watch mode (re-run on file change).
- `npm run test:run` – single run (for CI).

### 2.2 Where to put test files

Two common patterns:

- **Colocated:** `src/lib/utils.ts` → `src/lib/utils.test.ts`. Keeps tests next to code.
- **Centralized:** `tests/unit/utils.test.ts`, `tests/api/daily-todos.test.ts`. Keeps all tests in one place and avoids shipping test files if you don’t exclude them from build.

For this app, **colocated** under `src/` is simple; add `*.test.ts` to `.gitignore` for build output only if needed (Next.js doesn’t bundle them by default). Alternatively put everything under **`tests/`** and set `include` in `vitest.config.ts` to `["tests/**/*.{test,spec}.{ts,tsx}"]`.

### 2.3 Example – unit tests for `src/lib/utils.ts`

These are pure functions; no mocks needed. Create **`src/lib/utils.test.ts`** (or **`tests/unit/utils.test.ts`**):

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  formatDateLocal,
  getTodayLocalString,
  parseDateLocal,
  isSameDayLocal,
  scrollElementToTopOfScrollParent,
} from "./utils";

describe("formatDateLocal", () => {
  it("formats a date as YYYY-MM-DD", () => {
    const d = new Date(2026, 0, 15); // Jan 15, 2026
    expect(formatDateLocal(d)).toBe("2026-01-15");
  });
});

describe("getTodayLocalString", () => {
  it("returns YYYY-MM-DD format", () => {
    const s = getTodayLocalString();
    expect(s).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("parseDateLocal", () => {
  it("parses YYYY-MM-DD string", () => {
    expect(parseDateLocal("2026-01-15")).toEqual(new Date(2026, 0, 15));
  });

  it("throws on invalid format", () => {
    expect(() => parseDateLocal("not-a-date")).toThrow();
    expect(() => parseDateLocal("2026-13-01")).toThrow(); // invalid month
  });
});

describe("isSameDayLocal", () => {
  it("returns true for same calendar day", () => {
    const a = new Date(2026, 0, 15, 10, 0);
    const b = new Date(2026, 0, 15, 22, 0);
    expect(isSameDayLocal(a, b)).toBe(true);
  });

  it("returns false for different days", () => {
    const a = new Date(2026, 0, 15);
    const b = new Date(2026, 0, 16);
    expect(isSameDayLocal(a, b)).toBe(false);
  });
});

describe("scrollElementToTopOfScrollParent", () => {
  it("does not throw when element is null", () => {
    expect(() => scrollElementToTopOfScrollParent(null)).not.toThrow();
  });
});
```

Run: `npm run test:run src/lib/utils.test.ts`. Add more cases for edge dates (leap year, month boundaries) as needed.

---

## 3. Step 2 – Test API routes (integration)

API routes use **Next.js request/response**, **auth (session)**, and **Prisma**. You have two main options.

### 3.1 Option A – Test with a real test database (recommended for 1–2 routes)

1. Use a separate DB for tests (e.g. `DATABASE_URL` pointing to a test DB, or SQLite for local).
2. In the test file, import the **route handler** and call it with a **mocked `NextRequest`** and a way to capture the response.
3. Seed minimal data (or use migrations) and assert on status code and JSON body.

Example pattern for **`POST /api/attendance`** or **`PATCH /api/daily-todos/[id]`**:

- Build a `NextRequest` with `Request`/`Headers` and JSON body.
- Mock **`auth()`** (e.g. with `vi.mock("next-auth", () => ({ auth: vi.fn(() => ({ user: { id: "test-user-id", role: "TEAM_MEMBER" } })) }))`).
- Call the route handler: `const res = await POST(request)` (or the handler you export).
- `expect(res.status).toBe(200); const data = await res.json(); expect(data.success).toBe(true);`

If you use a test DB, run migrations (or `db:push`) before tests and optionally seed a test user. Keep tests isolated (e.g. create data per test or use transactions and roll back).

### 3.2 Option B – Mock Prisma

If you don’t want a test DB, mock **`@/lib/db/prisma`** (or wherever `prisma` is imported) with `vi.mock(...)` and stub `prisma.dailyTodo.update`, `prisma.attendanceRecord.create`, etc. Then you only test request/response shape and that the right Prisma methods were called with the right arguments. This is faster but doesn’t catch DB/schema issues.

### 3.3 Example – minimal API route test (mocked auth + Prisma)

Create **`src/app/api/daily-todos/[id]/route.test.ts`** (or under **`tests/api/`**):

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PATCH } from "./route";

vi.mock("next-auth", () => ({
  auth: vi.fn(() =>
    Promise.resolve({ user: { id: "user-1", role: "TEAM_MANAGER" } }),
  ),
}));

vi.mock("@/lib/db/prisma", () => ({
  default: {
    dailyTodo: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

describe("PATCH /api/daily-todos/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when not authenticated", async () => {
    vi.mocked((await import("next-auth")).auth).mockResolvedValueOnce(null);
    const req = new Request("http://localhost/api/daily-todos/todo-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "completed" }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "todo-1" }) });
    expect(res.status).toBe(401);
  });

  it("returns 400 when body is invalid", async () => {
    const req = new Request("http://localhost/api/daily-todos/todo-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "todo-1" }) });
    expect(res.status).toBe(400);
  });
});
```

Adjust to your actual route signature (Next 15 may pass `params` as a Promise). Add a test that mocks a successful `findUnique` + `update` and asserts **200** and **`{ success: true, data: ... }`**.

---

## 4. Step 3 – E2E with Playwright (optional)

E2E tests run against a real browser and your running app (local or staging). They catch full-stack and UI issues but are slower and need a running server.

### 4.1 Install and init

```bash
npm install -D @playwright/test
npx playwright install
```

Create **`playwright.config.ts`** at the project root:

```ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.CI
    ? undefined
    : {
        command: "npm run start",
        url: "http://localhost:3000",
        reuseExistingServer: !process.env.CW,
      },
});
```

- **testDir: "./e2e"** – put E2E specs in **`e2e/`**.
- **webServer** – in local dev, Playwright can start `npm run start` (or `npm run dev`) so you don’t have to run it manually. For CI you might start the server in a separate step and set **PLAYWRIGHT_BASE_URL**.

### 4.2 One E2E flow – login then dashboard

Create **`e2e/smoke.spec.ts`**:

```ts
import { test, expect } from "@playwright/test";

test("login and see dashboard", async ({ page }) => {
  await page.goto("/auth/login");
  await page
    .getByLabel(/email/i)
    .fill(process.env.TEST_USER_EMAIL ?? "test@example.com");
  await page
    .getByLabel(/password/i)
    .fill(process.env.TEST_USER_PASSWORD ?? "password");
  await page.getByRole("button", { name: /sign in|login/i }).click();
  await expect(page).toHaveURL(/\/(dashboard|$)/);
  await expect(page.getByText(/dashboard|GOAT|ERP/i).first()).toBeVisible({
    timeout: 10000,
  });
});
```

Use env vars for real test credentials; in CI, inject **TEST_USER_EMAIL** and **TEST_USER_PASSWORD** (or use a seeded test user). Add more flows later (e.g. open a team, check weekly todos; create a deadline).

Add script: `"test:e2e": "playwright test"` and optionally `"test:e2e:ui": "playwright test --ui"`.

---

## 5. Setup file and env

Create **`tests/setup.ts`** (or **`vitest.setup.ts`** at root) so Vitest runs it for every test file:

```ts
import { beforeAll, afterAll, vi } from "vitest";

// Optional: set env for tests
process.env.TZ = "Asia/Kolkata";

// Optional: global mocks
// vi.mock("next-auth", () => ({ auth: vi.fn() }));
```

If you use **`tests/`**, create **`tests/setup.ts`** and point **setupFiles** in **vitest.config.ts** to it.

For API route tests that hit a test DB, use a **`.env.test`** (or CI env) with **DATABASE_URL** and load it in setup (e.g. `dotenv` with `path: ".env.test"`).

---

## 6. What to test first (priority)

1. **`src/lib/utils.ts`** – date helpers, `scrollElementToTopOfScrollParent` (null check). Fast, no deps.
2. **One mutation API route** – e.g. **PATCH `/api/daily-todos/[id]`** or **POST `/api/attendance`**: auth required, 400 on bad input, 403 when role not allowed, 200 + correct shape when allowed. Use mocks or test DB.
3. **One E2E flow** – login → dashboard (or login → team → weekly todos). Proves app runs and critical path works.

Then add:

- More utils (e.g. any RBAC or validation helpers).
- More API routes (deadlines, clients, teams) following the same pattern.
- More E2E flows (create deadline, mark task complete).

---

## 7. Running tests in CI

- **Unit + integration:** `npm run test:run` (Vitest single run). Run on every PR; fail if exit code is non-zero.
- **E2E:** `npm run test:e2e` after starting the app (or let Playwright start it via **webServer**). Often run on main or before release; optional on every PR if slow.

Example (GitHub Actions):

```yaml
- run: npm ci
- run: npm run test:run
- run: npx playwright install --with-deps
  if: runner.os != 'Windows'
- run: npm run test:e2e
  env:
    PLAYWRIGHT_BASE_URL: ${{ steps.start.outputs.url }}
  if: github.ref == 'refs/heads/main'
```

---

## 8. Summary

| Step | Action                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------ |
| 1    | Add Vitest + config + `tests/setup.ts`; add `npm run test` and `test:run`.                             |
| 2    | Write unit tests for `src/lib/utils.ts` (date helpers, scroll helper).                                 |
| 3    | Write one API route test (e.g. PATCH daily-todos) with mocked auth (and optionally Prisma or test DB). |
| 4    | (Optional) Add Playwright, one E2E (login → dashboard).                                                |
| 5    | Run `test:run` in CI; add E2E when stable.                                                             |

This gives you a solid base to expand tests as you work on Phase 5 and beyond. For the Phase 5 checklist, see [phase-5-testing-observability.md](./phase-5-testing-observability.md).
