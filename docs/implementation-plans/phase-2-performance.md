# Phase 2: Performance (Backend & Serverless)

**Goal:** Reduce serverless invocations, DB load, and time-to-first-paint on dashboard and key pages.

**Depends on:** None. Can run in parallel with Phase 1.

**Related:** [IMPROVEMENT_ROADMAP.md §2](../IMPROVEMENT_ROADMAP.md), [PERFORMANCE_AUDIT.md](../PERFORMANCE_AUDIT.md), [SERVERLESS_OPTIMIZATION_AUDIT.md](../SERVERLESS_OPTIMIZATION_AUDIT.md), [REDIS_CACHING_PLAN.md](../REDIS_CACHING_PLAN.md)

---

## Verified references (current codebase)

| Doc / claim                         | Status                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard stats: multiple findAll() | ✅ PERFORMANCE_AUDIT §2.1 – still accurate; worth optimizing                                                                                                                                        |
| Client list                         | ✅ **Already done** – GET /api/clients uses `findAllForList()` (lightweight); see `src/app/api/clients/route.ts` and `clientService.findAllForList` in services.ts                                  |
| Redis usage                         | ✅ SERVERLESS §1.2 and REDIS_CACHING_PLAN – notifications **are** cached (`getCachedNotifications` in api/notifications/route.ts). REDIS_CACHING_PLAN “Gaps” section is outdated for notifications. |
| Stream routes count                 | ✅ **11** stream routes (SERVERLESS says 10; add `teams/[id]/stream`).                                                                                                                              |
| Duplicate teams fetch               | ✅ Team page + TeamProvider both fetch `/api/teams` – still valid; consider single source.                                                                                                          |

---

## 2.1 Dashboard stats API (high impact)

- [x] **Single aggregation for invoices**
  - `invoiceService.getCountsForDashboard()` now uses `groupBy` by status + `aggregate` for PAID revenue (one round-trip). Accountant uses `invoiceService.findRecent(10)` instead of `findAll().then(slice(0,10))`.
  - Ref: PERFORMANCE_AUDIT §2.1.

- [x] **Single aggregation for projects**
  - `projectService.getCountsForDashboard()` now uses `groupBy` by status with `_count` (no full table scan).

- [x] **Avoid heavy client list in stats**
  - Director stats use `clientService.findAllForList(undefined, true)` (lightweight); no full `findAll()`. Cache TTL/invalidation unchanged.
  - Ref: PERFORMANCE_AUDIT §2.1.

**Acceptance:** Dashboard stats endpoint makes fewer DB calls; cache hits remain fast.

---

## 2.2 Reduce serverless invocations

- [x] **Lazy-open SSE**
  - Open each stream only when the user is on the relevant page/tab (e.g. don’t open pipeline stream on dashboard). Close stream on navigate away (many places already do; verify).
  - Ref: SERVERLESS_OPTIMIZATION_AUDIT §2.

- [x] **Polling fallback**
  - Where SSE fails and polling is used (dashboard, NotificationBell, pipeline, weekly todos, attendance), consider increasing interval (e.g. 30s → 60s) and only poll when tab is visible (`document.visibilityState`).

- [ ] **Dashboard multi-fetch (optional)**
  - Consider one “dashboard bootstrap” API that returns minimal data for above-the-fold (stats + lightweight clients + shoots summary) to cut parallel fetches. Bigger change; can be Phase 2b.

- [x] **Single source for teams**
  - Team page and TeamProvider both fetch `/api/teams`. Consider fetching only in provider and passing data down, or use a shared cache (e.g. SWR/React Query) so both consume same request.
  - Ref: IMPROVEMENT_ROADMAP §2.2.

**Acceptance:** Fewer concurrent SSE connections per user; fewer polling calls when tab is hidden.

---

## 2.3 Database

- [x] **Composite indexes**
  - Added: Shoot `@@index([date, teamId])`, `@@index([clientId, date])`; Client `@@index([teamId])`, `@@index([isActive, isClosed])`. Run `npx prisma migrate dev` to apply.
  - Ref: PERFORMANCE_AUDIT.

- [x] **Pagination / limits**
  - Shoots: take 2000/500; taskService.findAll options.take (default 500, max 1000); staffService.findAll options.take (default 500, max 1000).
  - Ref: PERFORMANCE_AUDIT §2.

**Acceptance:** Slow query list reduced; large lists don’t return unbounded rows.

---

## 2.4 Redis and cache (verify only in this phase)

- [x] **Confirm invalidation**
  - Ensure client, shoot, team, and dashboard mutations call the right `invalidate*` functions so cache stays fresh. Spot-check a few routes.
- [ ] **Optional: longer TTLs**
  - Where freshness allows, consider slightly longer TTLs for high-traffic GETs (see REDIS_CACHING_PLAN and SERVERLESS §1.2).

**Note:** REDIS_CACHING_PLAN “No cache for notifications” in §1.3 Gaps is **outdated** – notifications use `getCachedNotifications`. Update that doc when touching it.

---

## Phase 2 completion checklist

- [x] Dashboard stats use single (or fewer) queries per entity; no heavy client findAll in stats path.
- [x] SSE opened only for current page; polling interval 30s→60s and visibility considered.
- [x] Composite indexes added (Shoot, Client); pagination/limits added (shoots, tasks, staff).
- [x] Cache invalidation spot-checked; REDIS_CACHING_PLAN §1.3 updated.
