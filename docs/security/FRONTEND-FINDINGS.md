# Frontend Findings — Code-Level Issues & Bulk-Data Rendering

Date: 2026-09-13
Scope: React/Next.js client code under `src/app/*`, `src/components/*`, `src/contexts/*`. Covers code-level vulnerabilities and behavior with large datasets (unbounded/unwindowed rendering, and whether pagination is actually used on the client).

Each finding follows: **Issue** (what's wrong and where) → **Impact** (what happens as a result) → **Approaches to fix** (2–3 options, roughly cheapest/fastest first).

---

## 1. Full Ably API key embedded in the client bundle — 🔴 Critical

**Issue:** [`ably-provider.tsx:9-26`](../../src/contexts/ably-provider.tsx#L9-L26) — `new Ably.Realtime({ key: NEXT_PUBLIC_ABLY_CLIENT_KEY })` runs in client code, and `NEXT_PUBLIC_*` env vars are inlined into the public JS bundle by Next.js at build time. This is the same root cause as `ARCHITECTURE-SECURITY-FINDINGS.md` #3, listed here because the vulnerable line is itself frontend code.

**Impact:** Any visitor can read this key out of the shipped JS (no login required) and connect to Ably directly, bypassing the app's own access control and channel-consumption logic entirely.

**Approaches to fix:** See `ARCHITECTURE-SECURITY-FINDINGS.md` #3 (server-issued per-user tokens via Ably Token Auth) and `BACKEND-FINDINGS.md` #1 (namespace channel names by org) — this needs both a key-issuance fix and a channel-naming fix to be fully closed.

---

## 2. Authorization is UI-only in several places, with no guarantee of a matching server check — 🟡 Medium

**Issue:** Multiple components gate action buttons behind role checks computed client-side, e.g. `canCreateClients = ["DIRECTOR","PROJECT_MANAGER"].includes(userRole)` in [`clients/page.tsx:169`](../../src/app/clients/page.tsx#L169). This is fine as UX, but it's only safe if every corresponding API route independently re-checks the same rule server-side — and per the architecture review, that enforcement is inconsistent (see `ARCHITECTURE-SECURITY-FINDINGS.md` #4).

**Impact:** A hidden button gives a false sense of security. If the paired API route was never audited (or is a route like `mobile/tasks` with no role check at all), hiding the button in the UI does nothing to stop a direct API call.

**Approaches to fix:**
1. Treat every client-side `can*`/role flag as UX-only, and cross-reference each one against its paired API route during code review to confirm server-side enforcement exists.
2. Centralize role-gating logic into a single shared hook/helper (e.g. `useCanPerform(action)`) that mirrors the backend's `ACTION_PERMISSIONS` table, so client and server checks can't drift apart.
3. Add an automated test suite that hits each mutating API route as each role and asserts the expected 200/403, independent of what the UI shows.

---

## 3. No client-side pagination, infinite scroll, or list virtualization anywhere — 🟠 High

**Issue:** Every "list" page fetches the entire dataset in one request and renders every row into the DOM in one pass. No virtualization library (`react-window`, `react-virtualized`, `@tanstack/react-virtual`, etc.) exists in `package.json`.

| Page | Fetch call | Pagination params sent? | Render |
|---|---|---|---|
| [`clients/page.tsx`](../../src/app/clients/page.tsx#L111-L126) | `GET /api/clients` | None | `filteredClients.map(...)` over the full in-memory array ([line 615](../../src/app/clients/page.tsx#L615)) |
| [`staff/page.tsx`](../../src/app/staff/page.tsx#L127) | `GET /api/staff` | None | `filteredStaff.map(...)` ([line 394](../../src/app/staff/page.tsx#L394)) |
| [`invoicing/page.tsx`](../../src/app/invoicing/page.tsx#L85) | `GET /api/invoices?{params}` | Only `status`/`search` filters | Full list rendered |

Search/filter boxes on these pages filter the already-fetched, complete array in the browser (e.g. `filteredClients`, [`clients/page.tsx:171`](../../src/app/clients/page.tsx#L171)) rather than asking the server for a filtered page — this only works because the server already sent everything (see `BACKEND-FINDINGS.md` #3).

**Impact:** Invisible for small/medium orgs. At hundreds of rows: slower initial paint and increasingly sluggish search-as-you-type (full-array `.filter()` on every keystroke, largely unmemoized). At thousands of rows: multi-second load times and high memory use per tab. At tens of thousands: effectively unusable.

**Approaches to fix:**
1. Retrofit real pagination (page controls + `page`/`limit` request params) once the backend supports it — use [`logs/page.tsx`](../../src/app/logs/page.tsx) as the in-repo template (it already does this correctly with a "Showing X to Y of Z" footer).
2. Move search/filtering server-side so the client only ever holds one page of data.
3. Add list virtualization (`@tanstack/react-virtual` is a lightweight fit) for any list that can realistically exceed ~200 rendered rows even after pagination, particularly the Kanban board (see finding #5).

---

## 4. Realtime updates trigger a full list re-fetch on every event — 🟡 Medium

**Issue:** [`clients/page.tsx:159-166`](../../src/app/clients/page.tsx#L159-L166) subscribes to Ably events `clients:created`/`clients:updated`/`clients:deleted` and calls `fetchClients()` — a full, unfiltered re-fetch of the entire list — on every such event from any user in the org.

**Impact:** At scale, every client create/edit/delete anywhere in the organization triggers every open browser tab to re-download and re-render the full list, multiplying the cost described in finding #3 by realtime event frequency.

**Approaches to fix:**
1. Patch the single changed record into existing state (insert/update/remove by id) instead of refetching the whole list, using the event payload where the org-scoping issue in `BACKEND-FINDINGS.md` #1 has been fixed.
2. Debounce/coalesce rapid successive events into a single refetch (e.g. trailing debounce of a few hundred ms) if patching individual records isn't feasible short-term.
3. Once pagination (finding #3) exists, scope the refetch to just the currently visible page instead of the full dataset.

---

## 5. Kanban/drag-and-drop board has no virtualization — 🟢 Low

**Issue:** [`kanban-board.tsx`](../../src/components/pipeline/kanban-board.tsx) uses `@dnd-kit` for drag-and-drop across columns; `@dnd-kit` does not virtualize its lists, so every task card in every column is a live DOM node and drag-sensor target simultaneously.

**Impact:** Hover/drag interactions degrade as the number of cards in a column grows, independent of whether the underlying `/api/pipeline`/`/api/tasks` data is paginated.

**Approaches to fix:**
1. Add column-level virtualization (`@tanstack/react-virtual` works alongside `@dnd-kit`) so only visible cards are mounted per column.
2. Cap the number of cards rendered per column with a "load more" affordance, consistent with backend pagination once added.
3. Re-evaluate once `/api/pipeline` pagination (`BACKEND-FINDINGS.md` #3) ships — a bounded page size may make virtualization unnecessary in practice.

---

## Checked, no issue found
- **XSS sinks:** no `dangerouslySetInnerHTML`, `eval(`, or `new Function(` anywhere in `src/` (project-wide search, zero matches). One thing to watch going forward: AI-generated script text from `/api/scripts/generate` is rendered as plain text today; if a future change ever pipes model output through a markdown/HTML renderer, note that the model's input includes unsanitized user fields (`additionalNotes`, `enhancementInstruction`, client `styleGuide`) — revisit sanitization if that rendering path changes.
- **Browser storage:** `localStorage`/`sessionStorage` usage is limited to a referrer path ([`clients/page.tsx:208`](../../src/app/clients/page.tsx#L208)) and a "last checked" timestamp ([`client-portal/assets/page.tsx:55`](../../src/app/client-portal/assets/page.tsx#L55)) — no tokens, session data, or PII stored client-side.
