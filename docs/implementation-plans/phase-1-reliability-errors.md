# Phase 1: Reliability & User-Facing Errors

**Goal:** Reduce client-side crashes and confusing errors; make API failures return consistent JSON.

**Depends on:** Nothing. Safe to do first.

**Related:** [IMPROVEMENT_ROADMAP.md §1](../IMPROVEMENT_ROADMAP.md), [CLIENT_SIDE_ERRORS.md](../CLIENT_SIDE_ERRORS.md)

---

## Verified references (current codebase)

| Doc / claim                     | Status                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------- |
| Error boundaries                | ✅ Implemented – `src/app/error.tsx`, `global-error.tsx`, `dashboard/error.tsx`               |
| Safe `response.json()` in v2.52 | ✅ team-weekly-todos, today-todos-card, app-sidebar, attendance-calendar-card                 |
| Phase 1 safe JSON + guards      | ✅ attendance, clients use `safeParseJson`; date-fns `isValid` + `Array.isArray` in key spots |

---

## 1.1 Add error boundaries

- [ ] **Add `src/app/error.tsx`**
  - Must be a Client Component (`"use client"`).
  - Receive `error`, `reset` from props; render a simple UI: short message (“Something went wrong”) + button that calls `reset()`.
  - Optionally `console.error(error)` or send to logging.
  - Ref: [Next.js error.js](https://nextjs.org/docs/app/api-reference/file-conventions/error).

- [ ] **Optional: `src/app/global-error.tsx`**
  - For errors in root layout; replace entire app with a minimal fallback (must include `<html>` and `<body>`).
  - Use when you want to catch layout-level failures.

- [ ] **Optional: boundary around dashboard content**
  - So one widget (e.g. today-todos, attendance card) failing doesn’t take down the whole dashboard. Wrap the dashboard page content in an error boundary component or use a route segment `error.tsx` under `dashboard/`.

**Acceptance:** Trigger a client error (e.g. throw in a component); see your custom UI and “Try again” instead of the default Next.js error page.

---

## 1.2 Consistent API error shape

- [x] **Create a small API error helper** (e.g. `src/lib/api-error.ts`)
  - `apiError(status, message, options?)` returns `NextResponse.json({ success: false, error: message, details? }, { status })`.
  - Used in API route `catch` blocks so body is always `{ success: false, error: string }`.

- [x] **Audit high-traffic API routes**
  - Helper used in: `dashboard/stats`, `clients`, `clients/[id]`, `attendance`, `daily-todos`, `teams`, `teams/[id]` (GET and mutation catch blocks).

**Acceptance:** Force a 500 (e.g. throw in an API route); client receives JSON `{ success: false, error: "..." }`, not plain text “Internal Server Error”.

---

## 1.3 Extend safe `response.json()` on the client

- [x] **Attendance page** (`src/app/attendance/page.tsx`)
  - All fetch responses use `safeParseJson()` from `@/lib/safe-parse-json` (try/catch inside helper; returns `{}` on parse failure).

- [x] **Clients page** (`src/app/clients/page.tsx`)
  - All fetch responses use `safeParseJson()`; client list and account checks use `Array.isArray(data.data)` before using data.

- [ ] **Other high-traffic pages** (optional in this phase)
  - Same treatment for any remaining pages that call `.json()` without try/catch (see IMPROVEMENT_ROADMAP §1.2 “Extend the same try/catch pattern”).

**Acceptance:** Simulate API returning HTML or plain text; no console `SyntaxError` and UI degrades gracefully (toast or empty state).

---

## 1.4 Invalid dates and non-array data (defensive)

- [x] **Audit date formatting**
  - Attendance: `isValid(d)` from date-fns used before `format(d, ...)` where `d` comes from API (e.g. `a.date`); CSV export uses `safeFormatDate` / `safeFormatTime` helpers.

- [x] **Audit `.map()` on API data**
  - Attendance: `Array.isArray(json.data) ? json.data : []` (or equivalent) before using list data; CSV rows use `Array.isArray(attendances) ? attendances : []`. Clients: `Array.isArray(data.data) ? data.data : []` when setting client list.

**Acceptance:** No client exception from invalid date or non-array in the audited paths.

---

## Phase 1 completion checklist

- [x] `error.tsx` (and optional `global-error.tsx`) added and tested.
- [x] API error helper in use in at least 5 critical routes; all return JSON on error.
- [x] Attendance and clients pages use safe `response.json()` pattern (`safeParseJson`).
- [x] Date/array guards added in at least 2–3 high-risk spots (attendance filters, CSV export, client list).
