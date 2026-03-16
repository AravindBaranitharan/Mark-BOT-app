# Phase 5: Testing & Observability

**Goal:** Add automated tests for critical paths and basic server-side observability.

**Depends on:** None. Can run in parallel with other phases.

**Related:** [IMPROVEMENT_ROADMAP.md §5](../IMPROVEMENT_ROADMAP.md)

**How to do it:** See **[TESTING_GUIDE.md](./TESTING_GUIDE.md)** for step-by-step setup (Vitest, where to put tests, mocking auth/Prisma, example utils + API tests, optional Playwright E2E, and CI).

---

## Verified references (current codebase)

| Item                              | Status                                                      |
| --------------------------------- | ----------------------------------------------------------- |
| No test framework in package.json | ✅ No Jest, Vitest, Playwright, or Cypress in dependencies. |
| API route structure               | ✅ Next.js App Router; API routes under `src/app/api/`.     |

---

## 5.1 Automated tests

- [ ] **Add test runner**
  - Add **Vitest** for unit/integration tests. See [TESTING_GUIDE.md §2](./TESTING_GUIDE.md#2-step-1--add-vitest-unit--integration): install Vitest + React plugin + jsdom, add `vitest.config.ts` with `@` alias and `tests/setup.ts`, add `npm run test` and `npm run test:run`.
  - Optional: **Playwright** for E2E; see [TESTING_GUIDE.md §4](./TESTING_GUIDE.md#4-step-3--e2e-with-playwright-optional).

- [ ] **Tests for shared utilities**
  - Date helpers in `src/lib/utils` (e.g. `formatDateLocal`, `getTodayLocalString`, `parseDateLocal`, `isSameDayLocal`); see [TESTING_GUIDE.md §2.3](./TESTING_GUIDE.md#23-example--unit-tests-for-srclibutilsts) for an example test file.
  - RBAC/role helpers if they’re pure functions.
  - Any `fetchJson` or API helper (mock `fetch`).

- [ ] **Tests for critical API routes**
  - At least one route that does auth + mutation: e.g. `PATCH /api/daily-todos/[id]` or `POST /api/attendance`. See [TESTING_GUIDE.md §3](./TESTING_GUIDE.md#3-step-2--test-api-routes-integration): use test DB or mock Prisma + mock `auth()`; assert status codes, JSON shape `{ success, data?, error? }`, and 403 when role not allowed.

- [ ] **One E2E flow (optional)**
  - e.g. login → dashboard loads. See [TESTING_GUIDE.md §4](./TESTING_GUIDE.md#4-step-3--e2e-with-playwright-optional): Playwright config, `e2e/smoke.spec.ts`, and `npm run test:e2e`.

**Acceptance:** `npm run test` (or similar) runs; at least 3–5 tests for utils and at least 1 API route test; optional 1 E2E.

---

## 5.2 Logging and monitoring

- [ ] **API error logging**
  - In API route catch blocks, log `error` (and optionally `request.url`, `userId` from session) with `console.error` or a logger. Ensures 500s are visible in Vercel (or your host) logs.

- [ ] **Health endpoint (optional)**
  - Add `GET /api/health` that checks DB connectivity (e.g. `prisma.$queryRaw` simple query) and optionally Redis `ping`. Return 200 with `{ ok: true }` or 503 with `{ ok: false }` for monitoring/uptime checks.

**Acceptance:** Trigger a 500 in an API route; see a clear log entry. Optional: health endpoint returns 200 when DB (and Redis) are up.

---

## Phase 5 completion checklist

- [ ] Vitest (or chosen runner) installed and at least one test file runs.
- [ ] At least one utility and one API route covered by tests.
- [ ] API errors logged in catch blocks (or centralized).
- [ ] Optional: `/api/health` implemented and documented.
