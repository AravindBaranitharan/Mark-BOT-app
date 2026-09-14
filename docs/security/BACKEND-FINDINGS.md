# Backend Findings — Pagination, Bulk-Data Handling & Cross-Tenant Leakage

Date: 2026-09-13
Scope: All `src/app/api/**/route.ts` handlers and `src/lib/db/services.ts`. Covers (1) a dedicated cross-tenant leakage check beyond what's already logged in `ARCHITECTURE-SECURITY-FINDINGS.md`, and (2) which list endpoints implement real server-side pagination versus returning an entire table's worth of rows per request.

Each finding follows: **Issue** (what's wrong and where) → **Impact** (what happens as a result) → **Approaches to fix** (2–3 options, roughly cheapest/fastest first).

---

## 1. Cross-tenant data leakage via realtime pub/sub channels — 🔴 Critical

**Issue:** `publish()` ([`pubsub/index.ts:161-179`](../../src/lib/pubsub/index.ts#L161-L179)) sends messages to Redis and Ably using channel names that are not namespaced by `organizationId`. A project-wide search of every `publish(...)` call site shows the majority use bare, global channel names — `"clients:created/updated/deleted"`, `"staff:list"`, `"tasks:created/updated/deleted/status-changed"`, `"shoots:created/updated/deleted/status-changed"`, `"reels:created/updated/deleted"`, `"deadlines:created/updated/deleted/status-changed"`, `"todos:created/updated/deleted"`, `"leave-requests:updated"`, `"posting-records:created/updated/status-changed"`, `"teams:list"`, `"calendar:events"`, `"activity-logs:new"` — and the payloads are full database records, not just change pings. Example: [`deadlines/route.ts:327`](../../src/app/api/deadlines/route.ts#L327) — `publish("deadlines:created", { action: "created", deadline })`, where `deadline` includes title, description, due date, and the client/assignee/creator names and emails, for every organization on the platform, on one shared channel.

Most frontend subscribers to these global channels are safe by accident (they discard the payload and trigger a normal, org-scoped refetch — e.g. [`clients/page.tsx:159-166`](../../src/app/clients/page.tsx#L159-L166)). But [`DeadlinesStreamProvider`](../../src/contexts/deadlines-stream-context.tsx#L120-L197) subscribes to the same global `deadlines:*` channels and **applies the raw pushed payload directly into component state** with no server round-trip and no org check.

**Impact:** Reproducible during completely normal use, with no attacker required: if Org A has any team/dashboard page open (mounting `DeadlinesStreamProvider`) at the same moment Org B's user creates/edits a deadline, Org A's browser silently receives and displays Org B's deadline — client name, assignee email, title, due date — mixed into Org A's own list with no visual distinction. Two unrelated paying customers, using the product normally, at the same time.

**Approaches to fix:**
1. Namespace every pub/sub channel by `organizationId` (e.g. `deadlines:org:${organizationId}:created`), deriving the org id server-side at publish time from the authenticated session already available in the route handler, and have subscribers request their own org-scoped channel list rather than hardcoding bare event names.
2. Audit every `useAblyChannel(s)` call whose handler mutates state directly (not just `DeadlinesStreamProvider`) and convert it to the safe pattern used elsewhere: discard the payload, trigger a tenant-scoped refetch instead of trusting pushed data.
3. Move to server-issued, per-tenant Ably tokens (see Architecture Findings #3) — even with a correctly scoped key, channel *names* must also stop being global, so this is complementary to, not a substitute for, approach 1.

---

## 2. Foreign keys not validated against the caller's own tenant on write — 🟡 Medium

**Issue:** [`tasks/route.ts:66-82`](../../src/app/api/tasks/route.ts#L66-L82) accepts `projectId` and `assigneeId` from the request body and passes them to `taskService.create()` with no check that the referenced `Project`/`User` belongs to the caller's own organization. The tenant extension stamps the new `Task` row itself with the caller's own `organizationId`, but does not validate that its foreign keys point within that same organization — Prisma's client-extension hook intercepts top-level model operations, not the relation traversal that happens later when a query does `include: { project, assignee }` on that task.

**Impact:** If an attacker obtains a valid Project/User id from a different organization (not sequentially guessable, but could be sourced from finding #1's leak or a future IDOR), they could create a Task in their own org whose `project`/`assignee` relation resolves into another tenant's data, which then renders inline wherever the app includes those relations. Lower likelihood than finding #1 (requires a foreign id first) but zero validation currently exists as a backstop.

**Approaches to fix:**
1. Add a shared `assertOwnedByOrg(model, id, organizationId)` helper and call it for every tenant-scoped foreign key accepted from a request body, before create/update.
2. Replace direct FK assignment with a `connect` that also filters by organization (e.g. `project: { connect: { id, organizationId } }`), which throws if the id doesn't belong to the caller's org.
3. Add an integration test per mutating endpoint that asserts a cross-org foreign key is rejected.

---

## Other tenant-isolation checks performed (no issue found)
`prismaUnscoped` usage was audited across the whole codebase — it's used in exactly two places, both in [`auth/config.ts`](../../src/lib/auth/config.ts) (`authorize()` and the `session` callback), both querying `Organization` by a known id to check trial/suspension status before a session exists. This matches its documented, intended use; no stray or unsafe usage found elsewhere.

---

## 3. Most list endpoints return the entire tenant's table on every call — 🟡 Medium

**Issue:** `GET /api/clients` (via [`clientService.findAllForList`, `services.ts:493-513`](../../src/lib/db/services.ts#L493-L513)), `/api/invoices` ([`route.ts:15-28`](../../src/app/api/invoices/route.ts#L15-L28)), `/api/staff`, `/api/reels`, `/api/salary`, `/api/topics`, `/api/deadlines`, `/api/daily-todos`, and `/api/pipeline` all call `prisma.<model>.findMany()` with no `take`/`skip` and no `page`/`limit` read from the request. Several also `include`/`select` nested relations per row (e.g. each client's `shoots: { select: { status: true } }`), so cost scales as rows × relation fan-out.

**Impact:** As an organization's data grows, each of these becomes a query and JSON response with no ceiling at all. Combined with the frontend rendering everything it receives in one pass (see `FRONTEND-FINDINGS.md`), this is the direct backend cause of degraded performance at scale — slow queries, large payloads, high memory use — with no server-side mechanism to cap the response even if the frontend wanted to ask for less.

**Approaches to fix:**
1. Add `page`/`limit` (default ~50, max ~200) to each endpoint above, mirroring the shape already used correctly by `/api/activity-logs` and `/api/mobile/*` (`{ data, pagination: { page, limit, total, totalPages } }`).
2. Move search/filtering server-side (`where` clauses) alongside pagination, rather than returning full data for the client to filter.
3. Add DB indexes on `organizationId` plus whatever column is used for the new `orderBy` (e.g. `createdAt`), since pagination performance depends on an efficient sort.

---

## 4. Hard-cap endpoints silently truncate rather than paginate — 🟡 Medium

**Issue:** `GET /api/shoots` ([`route.ts:92-94`](../../src/app/api/shoots/route.ts#L92-L94), `take: hasDateRange ? 2000 : 500`, with a code comment "pagination can be added later") and `taskService.findAll` (`take: Math.min(options?.take ?? 500, 1000)`) cap results via `take` with no corresponding `skip`/cursor.

**Impact:** This avoids an unbounded-response worst case, but once an org has more shoots/tasks than the cap, rows beyond it simply never appear in any response — no `hasMore` flag, no total count, no error. This can silently hide data from calendar views, dashboards, or exports without anyone noticing until a manual cross-check.

**Approaches to fix:**
1. Replace the hard cap with real `skip`/`take` pagination plus a `total` count, using the same pattern as finding #3's fix.
2. Short-term, add a `truncated: true` / `total` field to the response so the frontend can at least surface "showing 500 of 1,240 shoots" instead of silently hiding data.
3. Add server-side alerting/logging when a query hits the cap, so growth past the threshold is caught proactively rather than discovered by a user.

---

## 5. Dashboard/stats aggregation done in application code instead of the database — 🟢 Low

**Issue:** `GET /api/mobile/dashboard/stats` computes several aggregate numbers by pulling full row sets via `findMany()` and reducing them in JavaScript rather than using Prisma's `count()`, `aggregate()`, or `groupBy()` at the database layer.

**Impact:** The amount of data transferred from Postgres to the Node process (and held in memory) scales with total row count even though the endpoint only needs a handful of numbers back — unnecessary latency and memory pressure as data grows.

**Approaches to fix:**
1. Replace the manual reduction with `prisma.<model>.count({ where })` / `.aggregate()` / `.groupBy()` calls that do the computation in Postgres.
2. Cache the computed stats (Redis, short TTL) if they're read more often than the underlying data changes, reducing repeated aggregation cost.
3. Audit the equivalent web dashboard-stats endpoint for the same pattern and fix consistently.

---

## Reference implementations already in this codebase (do this correctly elsewhere)
- **`GET /api/activity-logs`** — real offset pagination (`limit`/`offset` → `take`/`skip`), consumed correctly by the frontend with page controls ([`src/app/logs/page.tsx`](../../src/app/logs/page.tsx)).
- **`GET /api/mobile/clients`** and **`GET /api/mobile/tasks`** — real page/limit pagination with a sensible max (100), total count, and `totalPages`.
- **`GET /api/notifications`** — a reasonable hard cap (`take: 50`) appropriate for a bell dropdown, not intended as a general pattern for full list views.

## Pagination summary table

| Endpoint | Bounded? | Mechanism |
|---|---|---|
| `GET /api/activity-logs` | ✅ Yes | Real pagination (`limit`/`offset` → `take`/`skip`) |
| `GET /api/notifications` | ✅ Yes (capped) | Hard cap `take: 50` — fine for a bell dropdown only |
| `GET /api/mobile/clients` | ✅ Yes | Real pagination (`page`/`limit`, max 100) |
| `GET /api/mobile/tasks` | ✅ Yes | Real pagination (`page`/`limit`, max 100) — but see finding #1 in `ARCHITECTURE-SECURITY-FINDINGS.md`: the underlying data itself is unscoped, so pagination alone doesn't fix the leak |
| `GET /api/shoots` | ⚠️ Partial | Hard-coded `take: 500/2000`, no `skip`, silent truncation |
| `taskService.findAll` | ⚠️ Partial | Soft cap `take` (500 default/1000 max), no `skip` |
| `GET /api/clients`, `/api/invoices`, `/api/staff`, `/api/reels`, `/api/salary`, `/api/topics`, `/api/deadlines`, `/api/daily-todos`, `/api/pipeline` | ❌ No | Fully unbounded `findMany()` |
| `GET /api/mobile/dashboard/stats` | ❌ No | Unbounded `findMany()` calls used for in-app aggregation |

---

## Recommendations (ordered)
1. **Fix the pub/sub tenant leak first** (finding #1) — it is actively leaking real customer data between tenants today, independent of everything else in this document.
2. Add per-FK ownership checks on create/update handlers (finding #2).
3. Add real pagination to every unbounded list endpoint (finding #3).
4. Replace the hard-coded caps on `/api/shoots` and `taskService.findAll` with real pagination (finding #4).
5. Move dashboard/stats aggregation to the DB layer (finding #5).
6. Once server-side pagination exists, update the frontend per `FRONTEND-FINDINGS.md` to request pages instead of fetching everything.
