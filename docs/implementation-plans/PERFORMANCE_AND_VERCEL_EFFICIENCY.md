# Performance & Vercel Efficiency Plan

This document outlines **what the app currently does** and **what can be done** to reduce **Vercel Fluid CPU**, **Fluid Memory**, and overall load, and to improve **Redis** and backend efficiency. It is based on a review of the codebase (API routes, SSE streams, cache layer, Redis, logging, and existing performance docs).

---

## 1. Current state summary

### 1.1 Already in place (done)

- **Notifications:** No SSE; refresh-only (GET on mount, 3 min poll when tab visible, refetch on bell open). Large Fluid saving.
- **Designing team deadlines:** One shared `/api/deadlines/stream` via DeadlinesStreamProvider (calendar + My Deadlines).
- **Production logging:** `logger.error` and `devLog`/`devWarn`; no `console.error`/log/warn in production hot paths (v2.63–v2.65).
- **Polling fallback:** 120s interval, 15s delay before starting (dashboard clients, pipeline, weekly todos).
- **Redis cache:** Used for dashboard stats, clients (list + by id), teams (list + by id), shoots, deadlines, attendance, activity-logs, reels, notifications, leave-requests, manager/designer clients, posting counter. TTLs defined in `src/lib/cache/index.ts`.
- **Auth.js:** Custom logger; no debug option (no DEBUG_ENABLED warning).
- **Vercel config:** `maxDuration: 30` for API routes (keeps function time bounded; stream routes still hold connections until client disconnects).

### 1.2 What still drives Fluid and load

- **Many SSE streams still open:** Dashboard (clients, attendance, today-todos), team pages (team stream, daily-todos, activity-logs, deadlines, posting-records), calendar (shoots), pipeline, attendance page, logs. Each stream = one long-lived serverless invocation.
- **Some GET APIs hit DB every time:** e.g. pipeline/tasks, daily-todos list (no Redis cache).
- **Redis:** Single client + single subscriber; `redis.keys(pattern)` used for invalidation (can be slow at scale).
- **No HTTP caching:** API responses don’t set `Cache-Control` for browser/CDN (except SSE no-cache).
- **No defer-by-visibility:** All SSE for a page start on mount (e.g. dashboard: 3 streams at once).

---

## 2. Goals

1. **Lower Fluid CPU and Memory:** Fewer long-lived connections (SSE → refresh where possible), fewer repeated heavy GETs.
2. **Use Redis well:** Cache more read-heavy GETs, avoid expensive operations (e.g. replace KEYS with SCAN), keep TTLs and invalidation sane.
3. **Reduce DB load:** Cache more, avoid N+1 and over-fetching.
4. **Keep UX acceptable:** Refresh/poll intervals and visibility-based loading should still feel responsive.

---

## 3. Recommendations (by category)

### 3.1 SSE → Refresh (highest impact on Fluid)

**Effect:** Each stream removed = one fewer long-lived invocation per user. Short GETs (with Redis cache) use much less CPU/memory duration than holding a stream open.

| Priority | Stream | Used by | Recommendation |
|----------|--------|---------|----------------|
| 1 | `/api/clients/stream` | Dashboard | Switch to refresh: GET `/api/clients` on mount, 3–5 min poll when `!document.hidden`, refetch on `visibilitychange`. Clients already cached in Redis. |
| 2 | `/api/attendance/stream` | Dashboard card + Attendance page | GET on mount + 2–3 min poll when visible; refetch on visibility. Attendance list already cached. |
| 3 | `/api/daily-todos/user-stream` | Dashboard TodayTodosCard | GET on mount + 2–3 min poll when visible. Add Redis cache for this GET if not present. |
| 4 | `/api/shoots/stream` | Calendar | GET on mount + when month changes + 3–5 min poll when visible. Shoots already cached by month. |
| 5 | `/api/pipeline/stream` | Pipeline page | GET on mount + 2–3 min poll when visible (or refetch on focus only). Add Redis cache for pipeline/tasks GET. |
| 6 | `/api/daily-todos/stream` | Team weekly todos | GET on mount + 2–3 min poll when visible. Add Redis cache for team daily-todos GET. |
| 7 | `/api/deadlines/stream` | Calendar + Designing (shared) | After #4, switch to refresh: GET + 3–5 min poll when visible. Deadlines already cached. |
| 8 | `/api/activity-logs/stream` | Logs page, TeamLogsSection | GET on mount + 1–2 min poll when visible. Activity-logs already cached. |
| 9 | `/api/posting-records/stream` | SMM/Designer tables, client panel | GET when section/panel opens + 2–3 min poll when visible. Add cache for posting records if needed. |
| 10 | `/api/teams/[id]/stream` | Team page | Refetch team on mount + on `visibilitychange` (or 3–5 min poll). Team by id already cached. |

**Implementation pattern (per stream):**

- Remove `EventSource` from the component; add `useEffect` that calls existing GET (or new GET) on mount.
- Add `setInterval` (e.g. 2–5 min) that runs only when `!document.hidden` and calls the same GET.
- Optionally: on `visibilitychange`, when `document.visibilityState === 'visible'`, refetch once (debounced).
- Keep toasts/UX for “new data” where relevant (e.g. compare previous list with new list and show a toast for new items).

**References:** [SSE_REFRESH_ANALYSIS.md](./SSE_REFRESH_ANALYSIS.md), [SSE_CONNECTIONS_ANALYSIS.md](../SSE_CONNECTIONS_ANALYSIS.md).

---

### 3.2 Defer SSE (or refresh) until section is visible (medium impact)

**Effect:** Fewer concurrent streams and less time with multiple streams open on dashboard and team pages.

- **Dashboard:** Open “clients” / “attendance” / “today-todos” **data fetch** (or, until you switch to refresh, their SSE) only when the card/section enters the viewport (`IntersectionObserver`). When the user scrolls to the card, start the poll (or SSE); until then, don’t.
- **Team page:** Same for below-the-fold sections: TeamLogsSection, DailyPostingListTable, client-panel posting (only when panel is open). Optional: defer weekly-todos and deadlines until section in view.

**Reference:** [SSE_DEFER_VISIBILITY_AUDIT.md](./SSE_DEFER_VISIBILITY_AUDIT.md).

---

### 3.3 Redis: cache more GETs and use SCAN instead of KEYS

**APIs that don’t use Redis yet (good candidates):**

- **GET /api/tasks** (and pipeline GET that uses taskService): High traffic when pipeline is open. Add cache key e.g. `tasks:user:${userId}` or `pipeline:user:${userId}`, TTL 1–2 min; invalidate on task create/update/delete (pubsub already publishes; invalidate in the same API handlers that publish).
- **GET /api/daily-todos** (team and user): Add cache for team list and user “today” list; TTL 1–2 min; invalidate on todo create/update/delete.
- **GET /api/pipeline** (when by userId): Same as tasks; can share cache with tasks or separate key.
- **GET /api/posting-records** (by manager/designer/client+month): Add cache with short TTL (1–2 min); invalidate when posting record is created/updated.

**Redis KEYS → SCAN:**

- `deleteCacheByPattern` in `src/lib/cache/index.ts` uses `redis.keys(pattern)`. In production, with many keys, `KEYS` blocks Redis. Use `SCAN` (cursor-based) to iterate and delete in chunks, or use a dedicated “tag” or set to track keys per pattern so you don’t need to scan the whole key space.
- Example pattern: maintain a set per “logical group” (e.g. `cache:keys:dashboard:stats`) and add keys to the set when you `setCache`; on invalidation, read from the set and delete those keys, then clear the set. Alternatively, implement `deleteCacheByPattern` with `SCAN` + `MATCH` and delete in batches.

---

### 3.4 Redis: connection and usage

- **Current:** One Redis client (getRedisClient) and one subscriber (getRedisSubscriber) per process. Serverless: each invocation may create connections; connection reuse depends on Vercel’s execution model.
- **Good practice:** Keep connection options (maxRetriesPerRequest, retryStrategy) as today. If you use Upstash or another serverless-friendly Redis, ensure the client is compatible (e.g. HTTP-based) to avoid holding TCP connections across invocations.
- **Pub/Sub:** Only stream routes subscribe. As you remove streams, subscription load goes down. Publishing (on create/update/delete) stays; that’s cheap. No change needed for pub/sub except fewer subscribers when streams are removed.
- **TTLs:** Current TTLs (30s–30 min) are reasonable. For newly cached endpoints (tasks, daily-todos), use 1–2 min so data stays fresh enough while cutting DB hits.

---

### 3.5 HTTP caching (optional, smaller impact)

- **Read-only GETs** that are not user-specific (e.g. public config, list of team types) could send `Cache-Control: public, s-maxage=60` so the edge/CDN caches. Most of your GETs are user- or session-specific, so browser/CDN caching is limited.
- For **user-specific** GETs, you can still use `Cache-Control: private, max-age=60` so the browser caches for 60s and reduces repeat requests from the same tab (e.g. when switching back to a tab that refetches). Apply only where staleness is acceptable (e.g. team list, client list).
- **SSE responses** already send `Cache-Control: no-cache`; keep that.

---

### 3.6 Database and API efficiency

- **Select only needed fields:** In Prisma, use `select` or `include` sparingly so you don’t over-fetch. Audit heavy routes (dashboard stats, activity-logs, tasks with relations) and trim includes.
- **N+1:** Where you loop and fetch (e.g. “for each X fetch Y”), prefer one query with `include` or a batch query. Check dashboard stats helpers, activity-logs, and any route that loads relations in a loop.
- **Pagination:** Ensure list endpoints (logs, notifications, etc.) use `take`/`skip` or cursor-based pagination and don’t load unbounded data.
- **Indexes:** Ensure DB indexes exist for common filters (e.g. `userId`, `teamId`, `createdAt`, `status`). Check Prisma schema and add indexes where queries are hot.

---

### 3.7 Vercel and function config

- **maxDuration:** Currently 30s for all API routes. Stream routes don’t “finish” until the client disconnects; they just hold the connection. Reducing the number of streams (SSE → refresh) is more impactful than changing maxDuration. If you keep a few streams, ensure only those routes have a higher limit if required (e.g. 60s), and leave the rest at 30s to avoid unnecessary cost.
- **Region:** You’re in `sin1`. Keep one region to avoid cross-region DB/Redis latency unless you need multi-region.
- **Edge:** Moving some read-only, non-DB routes to Edge can reduce cold starts and cost for very high request volume; for an ERP with many DB/Redis calls, the gain is limited. Optional later.

---

### 3.8 Frontend and bundle (minor impact on server, helps perceived performance)

- **Dynamic imports:** Use `next/dynamic` or `React.lazy` for heavy below-the-fold components (e.g. calendar, pipeline, logs table) so initial JS is smaller and first paint is faster. This doesn’t reduce Fluid directly but improves perceived performance and can reduce duplicate work if users navigate before everything loads.
- **Polling intervals:** Where you introduce or keep polling, use 2–5 min for low-churn data (clients, deadlines, shoots) and 1–2 min for medium-churn (todos, pipeline). Avoid sub-minute polling.

---

## 4. Implementation priority (summary)

| Priority | Action | Impact on Fluid / Redis / DB |
|----------|--------|------------------------------|
| 1 | Dashboard: clients stream → refresh (GET + 3–5 min poll + visibility) | High: removes 1 SSE per dashboard user |
| 2 | Dashboard: attendance + today-todos streams → refresh (GET + 2–3 min poll) | High: removes 2 more SSE per dashboard user |
| 3 | Add Redis cache for GET /api/tasks and pipeline GET; invalidate on task mutations | Medium: fewer DB hits on pipeline page |
| 4 | Calendar: shoots stream → refresh (GET + 3–5 min poll when visible) | High: removes 1 SSE per calendar user |
| 5 | Pipeline stream → refresh (GET + 2 min poll or focus-only); use cached tasks | High: removes 1 SSE per pipeline user |
| 6 | Team: daily-todos stream → refresh; add Redis cache for daily-todos GET | Medium–high: removes 1 SSE, fewer DB hits |
| 7 | Replace `redis.keys` with SCAN or key-set pattern in `deleteCacheByPattern` | Medium: avoids Redis blocking at scale |
| 8 | Defer dashboard cards’ fetch until in viewport (IntersectionObserver) | Medium: fewer concurrent requests on load |
| 9 | Deadlines, activity-logs, posting-records, team stream → refresh + cache where missing | High: removes remaining SSEs, more cache hits |
| 10 | HTTP Cache-Control on selected GETs (private, short max-age) | Low: fewer repeat requests from same tab |
| 11 | Audit Prisma selects/includes and add indexes | Medium: lower DB load and latency |

---

## 5. What to avoid

- **Don’t** add new long-lived SSE streams unless strictly necessary.
- **Don’t** use `redis.keys()` in production for large key sets; use SCAN or explicit key tracking.
- **Don’t** cache without invalidation on mutations (always invalidate or use short TTL where data changes).
- **Don’t** poll more often than needed (e.g. sub-minute for lists that don’t change in real time).
- **Don’t** log in production hot paths (already addressed with logger/devLog).

---

## 6. Monitoring

- **Vercel:** Watch Fluid Active CPU and Provisioned Memory after each batch of changes (e.g. after converting 2–3 streams to refresh).
- **Redis:** Monitor memory and command latency (e.g. KEYS vs SCAN after change). If using Upstash, use its dashboard.
- **API:** Use Vercel Logs or custom metrics to see request counts for `/api/*/stream` (should drop) and GETs like `/api/clients`, `/api/attendance`, `/api/daily-todos`, `/api/tasks` (will increase slightly with polling but each request is short-lived).
- **DB:** Monitor query volume and slow-query logs; after adding caches, expect fewer reads for cached endpoints.

---

## 7. References (in repo)

- [SSE_REFRESH_ANALYSIS.md](./SSE_REFRESH_ANALYSIS.md) – Which streams to replace with refresh.
- [SSE_CONNECTIONS_ANALYSIS.md](../SSE_CONNECTIONS_ANALYSIS.md) – Where SSE is used and concurrent load.
- [SSE_DEFER_VISIBILITY_AUDIT.md](./SSE_DEFER_VISIBILITY_AUDIT.md) – Defer-by-visibility candidates.
- [PERFORMANCE_OPTIMIZATION_V2.42_SPIKE.md](./PERFORMANCE_OPTIMIZATION_V2.42_SPIKE.md) – Context and earlier optimizations.
- [vercel-fluid-compute-logging-plan.md](./vercel-fluid-compute-logging-plan.md) – Logging (done).
- **Cache:** `src/lib/cache/index.ts` (TTLs, get/set/delete), `src/lib/cache/*.ts` (per-entity helpers).
- **Pub/sub:** `src/lib/pubsub/index.ts` (Redis publish/subscribe).

---

## 8. Checklist (concise)

- [ ] Replace dashboard clients stream with GET + 3–5 min poll + visibility refetch.
- [ ] Replace dashboard attendance and today-todos streams with GET + 2–3 min poll.
- [ ] Add Redis cache for GET /api/tasks (and pipeline GET); invalidate on task mutations.
- [ ] Replace calendar shoots stream with GET + 3–5 min poll when visible.
- [ ] Replace pipeline stream with GET + 2 min poll (or focus-only); rely on cached tasks.
- [ ] Replace team daily-todos stream with GET + 2–3 min poll; add Redis cache for daily-todos GET.
- [ ] Replace `redis.keys` in `deleteCacheByPattern` with SCAN or key-set invalidation.
- [ ] Defer dashboard cards’ data fetch until in viewport (IntersectionObserver).
- [ ] Replace remaining streams (deadlines, activity-logs, posting-records, team) with refresh; add cache where missing.
- [ ] Optionally add Cache-Control (private, max-age) to selected GETs.
- [ ] Audit Prisma queries (select/include, N+1) and add indexes for hot paths.
- [ ] Monitor Fluid CPU/Memory, Redis, and API/DB after each batch of changes.

This plan should be used as the single reference for **reducing Vercel Fluid usage** and **improving Redis and backend efficiency** across the application.
