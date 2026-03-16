# Phase 3: Frontend Quality & Maintainability

**Goal:** Cleaner build, consistent fetch/parse pattern, and easier-to-maintain components.

**Depends on:** Phase 1 recommended (so safe JSON pattern aligns with new helper).

**Related:** [IMPROVEMENT_ROADMAP.md §3](../IMPROVEMENT_ROADMAP.md)

---

## Verified references (current codebase)

| Item                                              | Status                                                                                                    |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| ESLint warnings (exhaustive-deps, no-img-element) | ✅ Build output shows these in calendar, clients, logs, attendance, sidebar, designer/manager cards, etc. |
| Viewport in metadata                              | ✅ Next.js warns to use `export const viewport` in several routes.                                        |
| Large components                                  | ✅ attendance/page.tsx, team-weekly-todos.tsx, clients/[id]/page.tsx are very large.                      |

---

## 3.1 ESLint and Next.js warnings

- [x] **react-hooks/exhaustive-deps**
  - Go through each reported file; either add the missing dependency or add an eslint-disable with a one-line comment explaining why the omission is intentional (e.g. “only run on mount”).
  - Files from last build: calendar/page.tsx, clients/[id]/page.tsx, logs/page.tsx, user-attendance-drawer.tsx, book-shoot-dialog.tsx, day-shoot-sheet.tsx, attendance-calendar-card.tsx, manage-designer-clients-dialog.tsx, social-media-date-details-sheet.tsx, social-media-deadline-calendar.tsx, client-inline-panel.tsx, client-shoot-drawer.tsx.

- [x] **@next/next/no-img-element**
  - designer-cards-section.tsx, manager-cards-section.tsx (line 146). Replace with `next/image` where feasible, or add eslint-disable with comment for external/avatar URLs.

- [x] **Viewport**
  - Move viewport from `metadata` export to `export const viewport` in the relevant layout(s) or pages. Next.js docs: [viewport export](https://nextjs.org/docs/app/api-reference/functions/generate-viewport).

**Acceptance:** Build runs with no (or minimal) ESLint/Next warnings, or each warning has a documented reason.

---

## 3.2 Reusable fetch + safe JSON helper

- [x] **Add `fetchJson` helper** (e.g. `src/lib/fetch-json.ts`)
  - Signature idea: `async function fetchJson<T>(url: string, options?: RequestInit): Promise<{ ok: boolean; data?: T; error?: string; status: number }>`.
  - Implementation: `fetch`, then `response.text()`, then try `JSON.parse(text)`; on parse failure set `data: undefined`, `error: text or "Invalid JSON"`. Set `ok` from `response.ok`.
  - Return a single shape so callers don’t need to try/catch `.json()` themselves.

- [x] **Use in 2–3 high-traffic components**
  - Dashboard page: client list and dashboard stats use `fetchJson`. Clients page: main list fetch and refresh use `fetchJson`. Attendance page: month attendance fetch and "my today" fetch in loadData use `fetchJson`.

**Acceptance:** New code path uses `fetchJson`; no duplicate try/catch JSON logic in updated files.

---

## 3.3 Large components (optional / incremental)

- [ ] **Identify extraction targets**
  - attendance/page.tsx: e.g. “month view”, “list view”, “leave requests” as separate components or hooks.
  - team-weekly-todos.tsx: e.g. “task list”, “task card”, “assign dialog” as subcomponents; `useTodoAssign`, `useTodoStatus` as hooks.
  - clients/[id]/page.tsx: e.g. “header”, “pipeline”, “reels” sections.

- [ ] **Extract one section per phase**
  - Start with the most self-contained (e.g. one dialog or one card). Move state down or into a hook so the parent stays readable.

**Acceptance:** At least one large file has a clear extraction (new file + import); no behavior change.

---

## Phase 3 completion checklist

- [x] Exhaustive-deps and no-img-element either fixed or explicitly suppressed with comments.
- [x] Viewport moved to `viewport` export where Next warned.
- [x] `fetchJson` added and used in at least 2 call sites (dashboard, clients, attendance).
- [ ] (Optional) One large component split into 1–2 smaller pieces.
