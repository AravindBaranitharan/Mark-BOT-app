# Performance Audit – Application & APIs

This document summarizes performance findings and prioritized recommendations for the GOAT ERP application (APIs, database, frontend).

---

## 1. Executive Summary

| Area                          | Severity | Key issues                                                                                             |
| ----------------------------- | -------- | ------------------------------------------------------------------------------------------------------ |
| **Dashboard stats API**       | High     | Redundant `invoiceService.findAll()` / `projectService.findAll()` calls; heavy client/project includes |
| **Client list service**       | High     | `clientService.findAll()` loads projects (with tasks), pipelines, shoots for every client              |
| **GET /api/clients/[id]**     | High     | Deep nested includes + separate count query; large payload                                             |
| **Leave approve (N+1)**       | Medium   | Per-day loop: attendance upsert + leave balance find/create/update                                     |
| **Dashboard page (frontend)** | Medium   | Sequential clients fetch after stats+shoots; 4+ requests with no batching                              |
| **Shoots / pipeline / staff** | Medium   | No pagination or `take` limits; unbounded result sets                                                  |
| **Database indexes**          | Medium   | Missing composite indexes for Shoot (date, teamId) and Client (teamId)                                 |
| **Team list**                 | Low      | Heavy include (members + user, clients) for sidebar                                                    |

Redis caching is already in place for many routes (see `REDIS_CACHING_PLAN.md`). This audit focuses on additional backend, DB, and frontend improvements.

---

## 2. API & Backend

### 2.1 Dashboard stats (`GET /api/dashboard/stats`) – HIGH

**Current behavior**

- **Director**: `getDirectorStats()` runs:
  - `projectService.findAll()` twice (once for total, once filtered to active)
  - `invoiceService.findAll()` four times (all, then filtered to PAID, SENT/DRAFT, OVERDUE, and reduce for revenue)
  - `clientService.findAll()` once (heavy: projects, pipelines, shoots)
  - Plus `getTeamPerformance()`, `getRecentActivity()`, and chart helpers
- **Accountant**: `invoiceService.findAll()` three times with different filters.

**Impact**: Repeated full-table (or large) reads; duplicate work and higher DB load.

**Recommendations**

1. **Single query per entity, filter in app or use aggregation**
   - One `invoiceService.findAll()` (or a new `invoiceService.getCountsByStatus()` / aggregation) and derive PAID/SENT/OVERDUE counts and revenue in memory, or use `groupBy`/raw for counts.
   - One `projectService.findAll()` and derive total vs active in memory.
2. **Lightweight client list for Director overview**
   - For dashboard overview, use a dedicated “light” client list (e.g. `id`, `name`, `teamId`, `postponedShootsCount`, `cancelledShootsCount`) or pre-aggregated counts instead of full `clientService.findAll()` with projects/pipelines/shoots.
3. **Rely on Redis**
   - Dashboard stats are already cached; ensure cache TTL and invalidation are correct so repeated hits don’t hit the DB.

---

### 2.2 Client list (`clientService.findAll`) – HIGH

**Current behavior** (`src/lib/db/services.ts`)

- `prisma.client.findMany` with:
  - `team: true`
  - `projects: { include: { tasks: true } }`
  - `pipelines: true`
  - `shoots: { select: { id, status } }`
- Then `getClientReelCounts(clientIds)` (one `groupBy`).

**Impact**: For N clients, this pulls all related projects, tasks, pipelines, and shoot id/status. Used by dashboard and clients list; can be very heavy as data grows.

**Recommendations**

1. **Separate “list” vs “detail”**
   - **List (dashboard, `/api/clients`)**: Only fields needed for list/cards (e.g. `id`, `name`, `email`, `company`, `teamId`, `team`, `inventoryVideos`, `isActive`, `isClosed`). Add `postponedShootsCount` / `cancelledShootsCount` via a single aggregate or cached counts; avoid loading full projects/pipelines/shoots.
   - **Detail**: Keep heavy load only for `GET /api/clients/[id]` (and continue caching it).
2. **New method**
   - e.g. `clientService.findAllForList(teamId?, includeInactive)` with a minimal `include`/`select` and optional count aggregates.

---

### 2.3 GET /api/clients/[id] – HIGH

**Current behavior**

- One `prisma.client.findUnique` with deep `include`: team, shoots (team, client, reels, shootStages with assignedTo), invoices, reels (with shoot).
- Separate `prisma.reel.count` for stashed reels.

**Impact**: Very large payload; two round-trips (findUnique + count). Already cached; cache helps repeat views but first load and post-invalidation are still expensive.

**Recommendations**

1. **Single query where possible**
   - Use a raw query or Prisma extension to get client + stashed count in one round-trip (e.g. subquery or `include` with `_count` on reels where `videoStatus = 'stashed'`), or keep count in a materialized/cached value updated on reel changes.
2. **Trim payload for list/dropdown usage**
   - If any callers only need basic client info, consider a lighter endpoint (e.g. `GET /api/clients/[id]?fields=id,name,email,team`) or reusing list data.
3. **Keep Redis**
   - Ensure `invalidateClientCache(teamId, clientId)` is called on all client/reel mutations so cache stays fresh without long TTL.

---

### 2.4 Leave approve – N+1 (Medium)

**Current behavior** (`src/app/api/leave-requests/[id]/approve/route.ts`)

- For each day in the leave range:
  - `prisma.attendance.upsert`
  - If paid leave: `monthlyLeaveBalance.findUnique` then `create` or `update` (and sometimes multiple updates).

**Impact**: For a 5-day leave, that’s 5+ attendance upserts and 5+ balance lookups/updates. Grows linearly with leave length.

**Recommendations**

1. **Batch attendance**
   - Use `prisma.$transaction` with multiple `attendance.upsert` in one transaction, or a single raw `INSERT ... ON CONFLICT DO UPDATE` for all dates.
2. **Leave balance**
   - Compute all (userId, year, month) pairs for the range; fetch all existing `MonthlyLeaveBalance` in one `findMany`; then one transaction with `createMany` (for new) and `updateMany` (for existing) instead of per-day find/create/update.

---

### 2.5 Unbounded list APIs – MEDIUM

**Current behavior**

- **GET /api/shoots**: No `take`/limit; date range can still return many rows.
- **GET /api/pipeline**: Uses `taskService.findAll(userId)` with no limit.
- **GET /api/staff**: `staffService.findAll()` loads all users with team memberships; no pagination.
- **GET /api/teams**: `teamService.findAll()` with members + user and clients; heavy for sidebar.

**Impact**: Large responses and higher memory/CPU when data grows; slower JSON serialization and transfer.

**Recommendations**

1. **Shoots**
   - Add a safe `take` (e.g. 500–1000) for calendar/list; document that very large ranges are paginated or capped.
2. **Pipeline / tasks**
   - Add `limit`/`offset` or `cursor`-based pagination to pipeline/task list APIs and use them in the UI (e.g. “Load more”).
3. **Staff**
   - Add server-side pagination (and optional search) to staff list; keep default page size small (e.g. 20).
4. **Teams**
   - For sidebar, add a “light” teams API (e.g. `id`, `name`, `displayOrder`, member count) and use it for nav; use full list only where needed (e.g. team management page).

---

### 2.6 Activity logs – ACCEPTABLE

- TEAM_MANAGER/TEAM_MEMBER: one `teamMembership` query then one main logs query with `take`/`skip`. Cache is used for first page. Acceptable; optional improvement is to cache per-role team IDs for a short TTL to avoid the membership query on every request.

---

## 3. Database

### 3.1 Indexes

**Current**

- Attendance: `@@index([userId, date])`, `@@index([date])`
- ActivityLog: `@@index([teamId, createdAt])`, `@@index([userId, createdAt])`
- ClientPostingRecord / ClientPostingMonthCounter: indexes on clientId, videoMonth, etc.
- Shoot: **no** composite index on `(date, teamId)` or `(date, clientId)`.

**Impact**: Calendar and filtered shoot lists (by month, team, client) may do full table or index scans.

**Recommendations**

1. **Shoot**
   - Add `@@index([date, teamId])` and/or `@@index([date, clientId])` for calendar and filtered queries.
2. **Client**
   - Add `@@index([teamId])` if filtering by team is common (e.g. `GET /api/clients?teamId=...`).
3. **LeaveRequest**
   - Already has `@@index([startDate, endDate])`; ensure it’s used by date-range filters.

After adding indexes, run `EXPLAIN ANALYZE` on heavy queries (shoots by month, clients by team) to confirm use.

---

### 3.2 Prisma usage

- Prefer `select` over `include` where only a few fields are needed (e.g. dropdowns, list rows).
- Avoid loading the same relation multiple times in one request (e.g. dashboard stats); centralize in one query or service method and reuse.

---

## 4. Frontend

### 4.1 Dashboard page – MEDIUM

**Current behavior**

1. `loadDashboard`: `Promise.all([stats, shoots])` then `await fetchClients()`.
2. Separate `useEffect` for “today” attendance (Directors/PMs).
3. Separate `useEffect` for attendance stats (Directors/PMs).
4. SSE for clients opens and calls `fetchClients()` again on connect.

**Impact**: Clients load after stats and shoots (waterfall). Four+ HTTP requests on load; duplicate initial clients fetch (loadDashboard + SSE init).

**Recommendations**

1. **Parallelize**
   - In one place, run in parallel: stats, shoots, clients, and (for Directors/PMs) both attendance and attendance/stats, e.g.:
     - `Promise.all([fetch('/api/dashboard/stats'), fetch('/api/shoots'), fetch('/api/clients'), fetch('/api/attendance?...'), fetch('/api/attendance/stats?...')])` (or omit attendance if not Director/PM).
   - Then distribute responses to state. This reduces time to first meaningful paint.
2. **Avoid duplicate clients fetch**
   - Use the result of the initial parallel batch to set clients; do not call `fetchClients()` again in the SSE effect when you already have data (e.g. only run “initial” fetch in SSE if clients are still empty or after a reconnect).
3. **Skeleton / loading**
   - Show skeletons per section (stats, shoots, clients, attendance) so the page feels responsive as each chunk arrives.

---

### 4.2 Attendance calendar card – LOW

**Current behavior**

- Fetches month range from `/api/attendance?startDate=...&endDate=...`.
- When user opens date details, fetches the same range again (or a single day) for full details.

**Recommendation**

- Reuse the already-fetched month data when opening the details dialog for a date (e.g. find that date in the cached month array). Only call the API again if you need fields not in the month payload (e.g. checkIn/checkOut) and consider adding those to the calendar response to avoid the extra request.

---

### 4.3 General

- Use `cache: "no-store"` only where freshness is required; for optional or secondary data, consider short `next.revalidate` or client-side stale-while-revalidate.
- Lazy-load heavy below-the-fold sections (e.g. large tables, charts) so initial bundle and data load stay smaller.

---

## 5. Prioritized Action List

| Priority | Action                                                                                         | Effort     | Impact |
| -------- | ---------------------------------------------------------------------------------------------- | ---------- | ------ |
| P0       | Dashboard stats: single invoice/project query + lightweight client overview                    | Medium     | High   |
| P0       | Client list: add `findAllForList` (minimal include) and use for dashboard + GET /api/clients   | Medium     | High   |
| P1       | GET /api/clients/[id]: combine client + stashed count in one query or cached counter           | Low–Medium | High   |
| P1       | Leave approve: batch attendance upserts and leave balance in one transaction                   | Medium     | Medium |
| P1       | Dashboard page: parallelize stats, shoots, clients, attendance; remove duplicate clients fetch | Low        | Medium |
| P2       | Shoots API: add `take` (e.g. 1000); document cap                                               | Low        | Medium |
| P2       | Add Shoot indexes: (date, teamId), (date, clientId); Client (teamId)                           | Low        | Medium |
| P2       | Pipeline / tasks / staff: add pagination and use in UI                                         | Medium     | Medium |
| P3       | Teams: lightweight sidebar endpoint (id, name, displayOrder, memberCount)                      | Low        | Low    |
| P3       | Attendance calendar: reuse month data for date-detail dialog                                   | Low        | Low    |

---

## 6. Monitoring Suggestions

- Add response-time logging or APM for: `GET /api/dashboard/stats`, `GET /api/clients`, `GET /api/clients/[id]`, `GET /api/shoots`, and leave-approve.
- Log slow Prisma queries (e.g. > 500 ms) and run `EXPLAIN ANALYZE` on them.
- Track cache hit rates for Redis-backed routes (dashboard stats, clients, attendance, etc.) to tune TTLs and invalidation.

Implementing the P0 and P1 items will give the largest gain; P2/P3 can be scheduled next.
