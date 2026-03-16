# Redis Caching – Implementation & Improvement Plan

This document maps **current** Redis cache usage and proposes **new or improved** caching across the app. All caching must respect **SSE/real-time** (invalidate on publish) and **role-based** data so cache keys include the right scope (e.g. `userId`, `teamId`, `role`).

---

## 1. Current State Summary

### 1.1 Cache Layer (`src/lib/cache/`)

| Module              | Key pattern                                                   | TTL         | Used in API?                                  | Invalidation                                            |
| ------------------- | ------------------------------------------------------------- | ----------- | --------------------------------------------- | ------------------------------------------------------- |
| **clients**         | `clients:list:{teamId\|all}:{includeInactive}`                | 5 min       | ✅ GET /api/clients                           | close, reopen, assign-team, CRUD client                 |
| **dashboard-stats** | `dashboard:stats:{userId}:{role}`                             | 2 min       | ✅ GET /api/dashboard/stats, mobile dashboard | invalidateDashboardStats() on client/shoot/team changes |
| **dashboard-stats** | `dashboard:overview:global`                                   | 2 min       | ✅ dashboard stats (global counts)            | invalidateDashboardStats()                              |
| **shoots**          | `shoots:calendar:{year}:{month}:{teamId\|all}`                | 5 min       | ✅ GET /api/shoots (single-month only)        | shoot CRUD, status, postpone                            |
| **teams**           | `teams:list:active` / `teams:list:all`                        | 10 min      | ✅ GET /api/teams (DIRECTOR/PM only)          | team CRUD, reorder                                      |
| **users**           | `user:email:{email}`, `user:{userId}:teams`                   | 1h / 30 min | ❌ Not used in API                            | manual invalidateUserCache                              |
| **activity-logs**   | `activity-logs:{base64(filters)}`, `activity-logs:recent:100` | 1 min / 1h  | ❌ Not used in API                            | invalidateLogsCache (on create)                         |

### 1.2 Where Cache Is Invalidated (No Read-Through)

- **Client**: close, reopen, assign-team, PUT/DELETE client, create client.
- **Dashboard**: same client/shoot/team mutations call `invalidateDashboardStats()`.
- **Shoots**: shoot create/update/delete/postpone/status call `invalidateShootCache(date)` or full.
- **Teams**: team create/update/delete/reorder call `invalidateTeamCache()`.

### 1.3 Gaps

- **Activity logs**: Cache module exists but GET `/api/activity-logs` never uses `getCachedLogs` / `cacheLogs`; no invalidation on log create.
- **User cache**: `getCachedUserByEmail` / `getCachedUserTeams` are never used in auth or team resolution.
- **Shoots**: Only single-month calendar is cached; multi-month or filtered lists are always DB.
- **No cache** (as originally documented) for: stashed-reels. (**Updated:** Notifications **are** cached: GET `/api/notifications` uses `getCachedNotifications` / `cacheNotifications`; `invalidateNotificationsCache(userId)` on read-all and PATCH read. Activity-logs, deadlines, attendance, reels, leave-requests, team-by-id, client-by-id, manager/designer clients, posting-records counter are also cached in API routes. See `src/app/api` and `src/lib/cache`.)

---

## 2. TTL Constants (Current & Proposed)

**Current** (`src/lib/cache/index.ts`):

```ts
DASHBOARD_STATS: 120,   // 2 min
CLIENT_LIST: 300,       // 5 min
TEAM_LIST: 600,         // 10 min
SHOOTS_CALENDAR: 300,   // 5 min
ACTIVITY_LOGS: 60,      // 1 min
USER_DATA: 3600,        // 1 hour
USER_TEAMS: 1800,       // 30 min
```

**Proposed additions** (same file):

```ts
DEADLINES_LIST: 120,        // 2 min – often changing
ATTENDANCE_MONTH: 60,       // 1 min – check-in/out real-time
ATTENDANCE_STATS: 60,      // 1 min
REELS_LIST: 120,           // 2 min – by client/shoot
NOTIFICATIONS: 30,         // 30 sec – user-specific, short
TEAM_BY_ID: 300,           // 5 min
CLIENT_BY_ID: 120,         // 2 min – detail view
MANAGER_CLIENTS: 120,      // 2 min
DESIGNER_CLIENTS: 120,     // 2 min
POSTING_COUNTER: 60,      // 1 min
LEAVE_REQUESTS: 120,      // 2 min
```

---

## 3. Implement or Wire Existing Cache

### 3.1 Activity logs (wire existing)

- **Route**: `GET /api/activity-logs`
- **Keys**: Already defined – `activity-logs:{base64(serializedFilters)}` (filters = teamId, startDate, endDate, entityType, limit, offset, etc.).
- **Behaviour**:
  - Before querying Prisma, call `getCachedLogs(filters)`. If hit, return cached data + `cached: true`.
  - After Prisma query, call `cacheLogs(filters, result)`.
  - On **create** (in `createActivityLog` or wherever logs are written), call `invalidateLogsCache()` so all filter variants are cleared (pattern `activity-logs:*`).
- **Note**: Filter key must be stable (e.g. sorted keys, same limit/offset). Consider caching only “first page” (e.g. limit=50, offset=0) to avoid key explosion.

### 3.2 User cache (optional – auth / team resolution)

- **Use**:
  - Auth: when looking up user by email (e.g. credentials provider), try `getCachedUserByEmail(email)` then DB; cache on success with `cacheUserByEmail`.
  - Team resolution: when resolving “user’s teams” for TEAM_MANAGER/TEAM_MEMBER, try `getCachedUserTeams(userId)` then DB; cache with `cacheUserTeams`.
- **Invalidation**: On user update, team membership change, or role change call `invalidateUserCache(userId, email)`.
- **Risk**: Stale role/membership can affect authorization; keep TTL low (e.g. 5–10 min) or invalidate aggressively.

---

## 4. New Caching Opportunities (Read-Through + Invalidation)

### 4.1 Deadlines

- **Route**: `GET /api/deadlines?teamId=…&clientId=…&shootIds=…`
- **Key**: `deadlines:list:{teamId}:{clientId}:{sortedShootIds}` (normalize empty to `all`).
- **TTL**: 2 min (DEADLINES_LIST).
- **Implementation**:
  - Add `src/lib/cache/deadlines.ts`: `getCachedDeadlines(teamId?, clientId?, shootIds?)`, `cacheDeadlines(…)`, `invalidateDeadlineCache(teamId?)`.
  - In GET handler: try cache → on miss run Prisma → cache result → return.
  - Invalidate on: POST/PUT/DELETE deadline (by teamId or broad `deadlines:*`).

### 4.2 Attendance (month view + stats)

- **Routes**: `GET /api/attendance` (list), `GET /api/attendance/stats` (stats).
- **Keys**:
  - List: `attendance:list:{userId}:{startDate}:{endDate}:{allUsers?}` (e.g. by month).
  - Stats: `attendance:stats:{userId}:{startDate}:{endDate}`.
- **TTL**: 1 min (ATTENDANCE_MONTH / ATTENDANCE_STATS) so real-time check-in/out still feels fresh; SSE can still push updates to UI.
- **Implementation**:
  - Add `src/lib/cache/attendance.ts`: get/cache/invalidate by userId and date range.
  - Invalidate on: POST/PUT attendance for that user and date.
- **Note**: Calendar often uses SSE; cache is for REST fallback and stats; keep TTL short.

### 4.3 Reels list

- **Route**: `GET /api/reels` (query by clientId, shootId, etc.).
- **Key**: `reels:list:{clientId}:{shootId}:{videoStatus}` (normalize empty).
- **TTL**: 2 min (REELS_LIST).
- **Implementation**:
  - Add `src/lib/cache/reels.ts`: get/cache/invalidate by clientId, shootId.
  - Invalidate on: reels create/update/delete (and optionally when client inventory is synced).

### 4.4 Notifications

- **Route**: `GET /api/notifications` (user-specific, take 50).
- **Key**: `notifications:user:{userId}`.
- **TTL**: 30 sec (NOTIFICATIONS) – balance between reducing DB load and freshness (notifications often use SSE).
- **Implementation**:
  - Add `src/lib/cache/notifications.ts`: get/cache/invalidate by userId.
  - Invalidate on: create notification for that user, read-all, or when notification is read (optional, or rely on short TTL).

### 4.5 Team by ID (or slug)

- **Route**: `GET /api/teams/[id]` (single team with members, etc.).
- **Key**: `team:detail:{id}` (id = team id or slug if you normalize).
- **TTL**: 5 min (TEAM_BY_ID).
- **Implementation**:
  - Add in `teams.ts`: `getCachedTeamById(id)`, `cacheTeamById(id, team)`, and invalidate in `invalidateTeamCache()` (delete `team:detail:{id}` when that team is updated/deleted).

### 4.6 Client by ID

- **Route**: `GET /api/clients/[id]` (heavy: shoots, reels, invoices, etc.).
- **Key**: `client:detail:{clientId}`.
- **TTL**: 2 min (CLIENT_BY_ID).
- **Implementation**:
  - Add in `clients.ts`: `getCachedClient(clientId)`, `cacheClient(clientId, client)`. Invalidate in existing `invalidateClientCache(teamId)` and on client update/delete (invalidate `client:detail:{id}`).

### 4.7 Manager / designer client lists

- **Routes**: `GET /api/social-media/managers/[managerId]/clients`, `GET /api/designers/[designerId]/clients`.
- **Keys**: `manager:clients:{managerId}`, `designer:clients:{designerId}`.
- **TTL**: 2 min (MANAGER_CLIENTS, DESIGNER_CLIENTS).
- **Implementation**:
  - Add small modules or keys in existing cache; invalidate when assignment is added/removed for that manager/designer.

### 4.8 Posting records counter

- **Route**: `GET /api/clients/[id]/posting-records/counter` (reel count by videoMonth).
- **Key**: `posting:counter:{clientId}:{videoMonth}`.
- **TTL**: 1 min (POSTING_COUNTER).
- **Implementation**:
  - Add in a new `src/lib/cache/posting.ts` or under clients; invalidate when posting records are assigned/updated/deleted for that client/month.

### 4.9 Leave requests

- **Route**: `GET /api/leave-requests` (filtered by user/role).
- **Key**: `leave-requests:list:{userId}:{role}:{status?}` (or similar).
- **TTL**: 2 min (LEAVE_REQUESTS).
- **Implementation**:
  - Add `src/lib/cache/leave-requests.ts`; invalidate on create/approve/reject.

---

## 5. Improvements to Existing Caches

### 5.1 Shoots – multi-month or flexible range

- **Current**: Only single-month calendar is cached (`shoots:calendar:{year}:{month}:{teamId}`).
- **Improvement**: Either:
  - Keep current strategy and document that multi-month requests are uncached (acceptable if most traffic is calendar single-month), or
  - Introduce a small number of “range” keys (e.g. by quarter) with a longer TTL, accepting slightly staler data for multi-month views.

### 5.2 Dashboard stats – global overview reuse

- **Current**: Global overview is cached and reused across users; per-user stats are cached by userId+role.
- **Improvement**: Ensure every mutation that affects global counts (clients, shoots, staff, revenue) calls `invalidateDashboardStats()` (no argument) so `dashboard:overview:global` is cleared; already mostly done – audit remaining mutation paths.

### 5.3 Clients list – cache after close/reopen

- **Current**: Close/reopen invalidate client cache and publish SSE; clients page uses optimistic UI and no refetch. Other consumers (e.g. dashboard, team pages) that call GET /api/clients will get fresh data after invalidation.
- **Improvement**: None required; ensure all client mutations (including assign-team) call `invalidateClientCache(teamId)` and optionally `invalidateDashboardStats()`.

### 5.4 Teams list – role-based key (optional)

- **Current**: Only DIRECTOR/PROJECT_MANAGER get cached list; key is `teams:list:active`.
- **Improvement**: If TEAM_MANAGER / TEAM_MEMBER lists become heavy, add keys like `teams:list:user:{userId}` and cache per-user team list with shorter TTL; invalidate on membership change.

---

## 6. Invalidation Rules (Summary)

- **On client change** (create/update/delete/close/reopen/assign-team): `invalidateClientCache(teamId)`, `invalidateDashboardStats()`, and if you add client-by-id cache: `deleteCache('client:detail:' + clientId)`.
- **On shoot change**: `invalidateShootCache(shootDate)` or full; `invalidateDashboardStats()`.
- **On team change**: `invalidateTeamCache()`; if team-by-id cache exists, delete `team:detail:{id}`.
- **On deadline change**: `invalidateDeadlineCache(teamId)` or pattern `deadlines:*`.
- **On attendance change**: invalidate `attendance:*` for that userId and date range.
- **On reel change**: invalidate reels list cache for that clientId/shootId; if client detail is cached, invalidate `client:detail:{clientId}`.
- **On notification create**: invalidate `notifications:user:{userId}`.
- **On activity log create**: `invalidateLogsCache()`.
- **On posting record change**: invalidate posting counter for that clientId and videoMonth.
- **On leave request change**: invalidate leave-requests cache for affected users.

---

## 7. Implementation Order (Suggested)

1. **Wire activity-logs** – use existing get/cache/invalidate in GET and on log create (quick win).
2. **Deadlines** – new cache module + GET cache + invalidation on deadline mutations.
3. **Attendance** – new cache for list + stats; short TTL; invalidate on attendance write.
4. **Client by ID** – extend clients cache; invalidate on client/shoot/reel changes.
5. **Team by ID** – extend teams cache; invalidate on team update.
6. **Notifications** – new cache; 30s TTL; invalidate on create/read.
7. **Reels list** – new cache; invalidate on reel CRUD.
8. **Manager/designer clients** – new keys; invalidate on assignment change.
9. **Posting counter** – new key; invalidate on posting record change.
10. **Leave requests** – new cache; invalidate on create/approve/reject.
11. **User cache** (optional) – wire in auth and team resolution with careful invalidation.

---

## 8. Files to Add or Touch

| Action                   | File                                                                                                                                                                                                                                                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add TTL constants        | `src/lib/cache/index.ts`                                                                                                                                                                                                                                                                                                    |
| Wire cache read/write    | `src/app/api/activity-logs/route.ts`                                                                                                                                                                                                                                                                                        |
| Invalidate on log create | Wherever `createActivityLog` is called (or inside it) – consider `invalidateLogsCache()` in logger or in each route                                                                                                                                                                                                         |
| Add module               | `src/lib/cache/deadlines.ts`                                                                                                                                                                                                                                                                                                |
| Add module               | `src/lib/cache/attendance.ts`                                                                                                                                                                                                                                                                                               |
| Add module               | `src/lib/cache/reels.ts`                                                                                                                                                                                                                                                                                                    |
| Add module               | `src/lib/cache/notifications.ts`                                                                                                                                                                                                                                                                                            |
| Add module               | `src/lib/cache/posting.ts` (or under clients)                                                                                                                                                                                                                                                                               |
| Add module               | `src/lib/cache/leave-requests.ts`                                                                                                                                                                                                                                                                                           |
| Extend                   | `src/lib/cache/teams.ts` (team by id)                                                                                                                                                                                                                                                                                       |
| Extend                   | `src/lib/cache/clients.ts` (client by id)                                                                                                                                                                                                                                                                                   |
| GET + invalidate         | `src/app/api/deadlines/route.ts`, `src/app/api/attendance/route.ts`, `src/app/api/attendance/stats/route.ts`, `src/app/api/reels/route.ts`, `src/app/api/notifications/route.ts`, `src/app/api/teams/[id]/route.ts`, `src/app/api/clients/[id]/route.ts`, manager/designer clients, posting-records/counter, leave-requests |

---

## 9. Risk and Best Practices

- **Stale data**: Prefer shorter TTL for real-time-heavy data (attendance, notifications); always invalidate on write.
- **SSE**: When a route publishes SSE (e.g. clients, shoots, deadlines), invalidate the corresponding cache on that write so the next REST GET sees fresh data.
- **Key cardinality**: Avoid unbounded keys (e.g. per-offset activity logs); cache first page or a few fixed variants.
- **Redis down**: Current pattern (getCache returns null on error) allows fallback to DB; keep that behaviour.
- **Metrics**: Optionally log cache hit/miss for hot paths (e.g. dashboard, clients) to tune TTL and keys.

This plan gives a single place to implement or improve Redis caching across the app while keeping invalidation and SSE behaviour consistent.
