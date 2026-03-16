# Serverless Function Usage – Audit & Minimization Guide

This document audits the codebase for patterns that drive **high serverless function usage** on Vercel and provides actionable steps to minimize invocations and cost.

**Related docs:** [STREAMING_SSE.md](./STREAMING_SSE.md) (SSE error rates), [PERFORMANCE_AUDIT.md](./PERFORMANCE_AUDIT.md) (API/DB performance), [REDIS_CACHING_PLAN.md](./REDIS_CACHING_PLAN.md) (caching).

---

## 1. Executive Summary

| Category                     | Impact on Invocations | Key Findings                                                                                                               |
| ---------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **SSE / stream routes**      | **Very high**         | 10 stream endpoints; each open connection = 1 invocation; timeouts count as errors; clients reconnect → more invocations   |
| **Polling fallbacks**        | **High**              | Dashboard, NotificationBell, Pipeline, Weekly Todos, Attendance use 30s polling when SSE fails → steady API calls          |
| **Multi-fetch on page load** | **Medium**            | Dashboard: stats + shoots + clients (+ optional attendance) in parallel; Teams page + TeamProvider both fetch `/api/teams` |
| **`cache: "no-store"`**      | **Medium**            | Dashboard, TeamContext, AttendanceCalendarCard bypass cache → every visit = fresh serverless + DB                          |
| **Middleware**               | **Per navigation**    | Runs on every non-API request (page load, client nav); `getToken()` + RBAC; not bypassable for protected app               |
| **API route count**          | **Baseline**          | 90+ route handlers; each unique request path/method = potential invocation                                                 |

**Top levers to reduce usage:** (1) Reduce or replace long-lived SSE with polling or external real-time, (2) Consolidate/batch API calls and add caching, (3) Use HTTP cache where safe, (4) Lazy-load and scope SSE/polling to visible pages only.

---

## 1.1 Infinite Loops & Runaway Timers Audit

A full pass was done to avoid **infinite loops** and **runaway API/timers** that could spike Vercel Fluid CPU.

**Checked:**

- **No `while(true)` or unbounded loops** in the app or API routes.
- **API routes:** All `while`/`for` loops are bounded (date ranges, fixed counts, e.g. leave-requests approve, posting-records, posting-schedule, generate-month, password generation).
- **Stream routes:** Every SSE route clears `setInterval(keepAlive)` in `request.signal.addEventListener("abort", ...)`; no server-side timer leak.
- **Frontend `useEffect`:** No effect dependency loop found where an effect depends on state it sets (which would re-run forever). Fetch/SSE effects use stable deps (`session?.user?.id`, `pathname`, `useCallback` fetch).
- **Polling:** All polling uses `setInterval` and is cleared in the same effect’s cleanup or when SSE reconnects; no duplicate intervals from re-running the effect without cleanup.

**Fix applied:**

- **Attendance page:** The “day change” effect set a `setTimeout` that, after midnight, created a `setInterval`. The `return () => clearInterval(dailyInterval)` inside the timeout callback does **not** run on unmount (setTimeout ignores that return). So after midnight, the “every minute” interval was never cleared when leaving the page. **Fix:** Store the post-midnight interval in a ref (`dailyIntervalRef`) and clear it in the effect cleanup so unmount always clears both the main interval and the post-midnight one.

**Recommendation:** When adding `setTimeout`/`setInterval` inside an effect, always clear them in that effect’s **return** cleanup; if a timer creates another timer, store the inner handle in a ref and clear it in the same cleanup.

---

## 1.2 Redis Caching – Current Usage

Redis is used for **read-through cache** in these API routes (see `src/lib/cache/` and route handlers):

| Route / area                | Cache helper                                          | Notes                                  |
| --------------------------- | ----------------------------------------------------- | -------------------------------------- |
| `GET /api/dashboard/stats`  | `getCachedDashboardStats`, `getCachedGlobalOverview`  | 2 min TTL                              |
| `GET /api/clients`          | `getCachedClients`                                    | 5 min; invalidated on client mutations |
| `GET /api/clients/[id]`     | `getCachedClient`                                     | 2 min                                  |
| `GET /api/teams`            | `getCachedTeams`                                      | 10 min                                 |
| `GET /api/teams/[id]`       | `getCachedTeam`                                       | 5 min                                  |
| `GET /api/shoots`           | `getCachedShoots`                                     | 5 min (single-month calendar)          |
| `GET /api/notifications`    | `getCachedNotifications`                              | 30 s                                   |
| `GET /api/activity-logs`    | `getCachedLogsResponse`                               | 1 min                                  |
| `GET /api/deadlines`        | `getCachedDeadlines`                                  | 2 min                                  |
| `GET /api/attendance`       | `getCachedAttendanceList`                             | 1 min                                  |
| `GET /api/attendance/stats` | `getCachedAttendanceStats`                            | 1 min                                  |
| `GET /api/reels`            | `getCachedReels`                                      | 2 min                                  |
| `GET /api/leave-requests`   | `getCachedLeaveRequests`                              | 2 min                                  |
| Manager/designer clients    | `getCachedManagerClients`, `getCachedDesignerClients` | 2 min                                  |
| Posting counter             | `getCachedPostingCounter`                             | 1 min                                  |

**To reduce serverless + DB load:** Keep Redis wired for all high-traffic GETs, use correct invalidation on mutations (client, shoot, team, etc.), and consider slightly longer TTLs where freshness allows. See [REDIS_CACHING_PLAN.md](./REDIS_CACHING_PLAN.md) for more routes and TTLs.

---

## 1.3 Vercel Fluid CPU – What Drives It & How to Reduce

**Fluid CPU** is consumed by:

1. **Long-running serverless invocations** – e.g. SSE stream handlers (one per open connection until timeout/close).
2. **Frequent invocations** – many GETs (dashboard, clients, teams, notifications, etc.) and polling when SSE fails.
3. **Heavy work per request** – large Prisma queries, no cache hit, or repeated work in a single handler.

**Changes that help:**

- **Fix timer/interval leaks** (e.g. attendance post-midnight interval) so unmount stops all timers and doesn’t leave work running.
- **Reduce client-side timer frequency** where safe (e.g. `useSafeSSEUpdates` processQueue interval increased from 1s to 3s to lower CPU).
- **Rely on Redis** for high-traffic GETs so most requests are cache hits and do minimal DB/CPU.
- **Limit concurrent SSE** – open streams only for the current page/tab; close on navigate away (already done in most places).
- **Increase polling interval** when using fallback (e.g. 30s → 60s) and only poll when tab is visible.
- **Single dashboard API** – one request instead of several (stats + shoots + clients) cuts invocations and total CPU per load.

If Fluid CPU remains high, check Vercel’s function logs for the busiest routes and add or tighten Redis for those; then review any remaining heavy queries in [PERFORMANCE_AUDIT.md](./PERFORMANCE_AUDIT.md).

---

## 2. Stream (SSE) Routes – Highest Impact

These routes keep a serverless function **running for the duration of the connection** (up to `maxDuration`, e.g. 60s). Each connection = 1 invocation; when the function times out or the client disconnects, the platform often counts it as an error. Clients that auto-reconnect or fall back to polling create more invocations.

| Route                              | File                                   | Used by                                   | Notes                                      |
| ---------------------------------- | -------------------------------------- | ----------------------------------------- | ------------------------------------------ |
| `GET /api/notifications/stream`    | `api/notifications/stream/route.ts`    | NotificationBell (layout)                 | Open on every app load for logged-in users |
| `GET /api/activity-logs/stream`    | `api/activity-logs/stream/route.ts`    | Logs pages                                | Open when user is on /logs or team logs    |
| `GET /api/deadlines/stream`        | `api/deadlines/stream/route.ts`        | Social media calendar, Designer deadlines | Per-team or global                         |
| `GET /api/shoots/stream`           | `api/shoots/stream/route.ts`           | Calendar, Today Todos, Client drawer      | Calendar/shoots views                      |
| `GET /api/daily-todos/stream`      | `api/daily-todos/stream/route.ts`      | Today Todos card, Team weekly todos       | Dashboard + team page                      |
| `GET /api/daily-todos/user-stream` | `api/daily-todos/user-stream/route.ts` | User-scoped todos                         | Similar to above, user filter              |
| `GET /api/attendance/stream`       | `api/attendance/stream/route.ts`       | Attendance page                           | Open when on /attendance                   |
| `GET /api/posting-records/stream`  | `api/posting-records/stream/route.ts`  | Posting list table                        | Content/social views                       |
| `GET /api/pipeline/stream`         | `api/pipeline/stream/route.ts`         | Pipeline page                             | Open when on /pipeline                     |
| `GET /api/clients/stream`          | `api/clients/stream/route.ts`          | Dashboard                                 | Open when on dashboard                     |
| `GET /api/teams/[id]/stream`       | `api/teams/[id]/stream/route.ts`       | Team page                                 | Members updated; open when on team detail  |

**Total: 11 stream routes.** Each open connection = 1 long-running invocation.

**Why usage is high:**

- One user with dashboard + sidebar (notifications) can have **2 stream connections** (clients + notifications).
- Navigating to Pipeline, Calendar, Attendance, Logs, etc. opens **additional** streams.
- Each stream runs until timeout (e.g. 60s) or disconnect; then the client may reconnect or poll, causing more invocations.

**Minimization options:**

1. **Lazy-open streams:** Only open an SSE connection when the relevant page/tab is visible (e.g. don’t open pipeline stream on dashboard).
2. **Single shared stream (advanced):** One endpoint that multiplexes event types; reduces number of long-running functions (requires API and client refactor).
3. **Replace with polling:** For less time-critical data, use a single polling interval (e.g. 60–120s) instead of SSE to reduce long-running invocations (see [STREAMING_SSE.md](./STREAMING_SSE.md)).
4. **External real-time:** Use Pusher/Ably/etc. for real-time; Next.js only publishes events (no long-lived serverless).
5. **Keep `maxDuration = 60`** (or higher on Pro) so each invocation runs longer and reconnects are less frequent.

---

## 3. Polling Fallbacks – High Impact

When SSE fails or is closed, several components fall back to **periodic polling**. Each poll = one or more serverless invocations.

| Location               | Interval | API called                                                  | When active                                                   |
| ---------------------- | -------- | ----------------------------------------------------------- | ------------------------------------------------------------- |
| Dashboard (`page.tsx`) | 30s      | `/api/clients` (and refetch of stats/shoots in same effect) | When SSE `/api/clients/stream` is closed after 3 errors       |
| NotificationBell       | 30s      | `/api/notifications`                                        | When SSE `/api/notifications/stream` is closed after 3 errors |
| Pipeline page          | 30s      | `fetchTasks()` (pipeline API)                               | When SSE `/api/pipeline/stream` is closed after 3 errors      |
| Team weekly todos      | 30s      | Daily todos API                                             | When SSE daily-todos stream is closed                         |
| Attendance page        | 60s      | `checkDayChange` (can trigger attendance fetch)             | Always (day change check)                                     |

**Minimization:**

- Prefer **one-time** refetch on SSE reconnect or manual refresh instead of starting polling when SSE drops (where UX allows).
- If keeping polling: increase interval to **60s or 120s** and only run when tab is visible (`document.hidden`).
- Ensure polling is **cleared** when user navigates away or when SSE reconnects (already done in most places).

---

## 4. Multi-Fetch and Duplicate Calls on Load

### 4.1 Dashboard (`src/app/dashboard/page.tsx`)

- **Initial load:** Fetches in parallel: `/api/dashboard/stats`, `/api/shoots`, `/api/clients` (and optionally attendance stats). All with `cache: "no-store"`.
- **SSE:** Opens `/api/clients/stream` for live client list.
- **Effect:** Every dashboard visit = at least **3–4** serverless invocations (stats, shoots, clients, stream), plus attendance if shown.

**Suggestions:**

- Add a **single “dashboard bootstrap” API** (e.g. `GET /api/dashboard?data=stats,shoots,clients`) that returns all in one response; one invocation per load.
- Or keep separate endpoints but use **HTTP cache** (e.g. `next: { revalidate: 60 }`) for stats/shoots if data can be slightly stale.
- Ensure Redis (or other) caching is used in dashboard stats and client list (see [REDIS_CACHING_PLAN.md](./REDIS_CACHING_PLAN.md)).

### 4.2 Teams Data

- **TeamProvider** (`contexts/team-context.tsx`): Fetches `/api/teams` with `cache: "no-store"` when authenticated; used by sidebar.
- **Teams page** (`app/teams/page.tsx`): Also fetches teams.
- **Team page** (`app/teams/[id]/page.tsx`): Fetches `/api/teams` and then `/api/teams/[id]`.

So a single navigation (e.g. Dashboard → Teams) can trigger **multiple** `/api/teams` calls (provider + page).

**Suggestion:** Rely on TeamProvider as single source of truth; teams page and team detail page read from context first and only fetch when missing or after mutation.

### 4.3 Other Heavy Pages

- **Attendance:** Many `fetch` calls (attendance, stats, staff, leave balance) and one SSE; day-change interval adds extra requests.
- **Client detail / Team detail:** Inline panels and drawers often fetch clients, shoots, deadlines, posting records, reels on open — each opening = several API calls.

**Suggestion:** Where possible, pass data from parent (list → detail) or use a small client-side cache (e.g. SWR with `dedupingInterval`) to avoid refetching the same resource in a short window.

---

## 5. Cache and Revalidation

### 5.1 Explicit `cache: "no-store"`

Forces every request to hit the server (serverless + DB). Used in:

| File                                                | Endpoint / use                                        |
| --------------------------------------------------- | ----------------------------------------------------- |
| `app/dashboard/page.tsx`                            | `/api/clients`, `/api/dashboard/stats`, `/api/shoots` |
| `contexts/team-context.tsx`                         | `/api/teams`                                          |
| `components/dashboard/attendance-calendar-card.tsx` | Attendance URL, stats                                 |

**Suggestions:**

- Use **short revalidate** (e.g. `next: { revalidate: 60 }`) instead of `no-store` where freshness of 1–2 minutes is acceptable.
- Rely on **Redis** (or existing cache layer) in the API so that even with `no-store`, the API responds from cache when valid (see [REDIS_CACHING_PLAN.md](./REDIS_CACHING_PLAN.md)).

### 5.2 No Client-Side Deduplication

There is no project-wide use of SWR/React Query/TanStack Query. Multiple components can trigger the same `fetch()` in a short time (e.g. same team or same client in two panels).

**Suggestion:** Introduce a data layer (e.g. SWR or TanStack Query) with a **deduping interval** (e.g. 5–10s) and optional **stale-while-revalidate** so repeated reads don’t each cause a new serverless call.

---

## 6. Middleware

**File:** `middleware.ts` (root)

**Runs on:** Every request **except** `/api/*`, `_next/static`, `_next/image`, `favicon.ico`. So every **page navigation** (including client-side) that hits the server triggers middleware.

**Work done:**

- `getToken({ req: request, secret })` (JWT decode/session lookup).
- Role-based redirects and public-route checks.

**Impact:** Middleware runs in **Edge** on Vercel; it’s not a Node serverless function, but it still consumes invocation/edge usage. Reducing **number of full page loads** (e.g. more client-side navigation, fewer full reloads) reduces middleware runs.

---

## 7. API Routes – Inventory and Risk

Below is a concise list of API routes that are **likely to be called often** (per page load or per user action). This does not list every route, but those that contribute most to invocation volume.

### 7.1 High Traffic (per user session)

- `GET /api/teams` – TeamProvider + Teams page + sidebar.
- `GET /api/clients` – Dashboard, Clients page, dialogs.
- `GET /api/dashboard/stats` – Dashboard load.
- `GET /api/shoots` – Dashboard, Calendar, team/client views.
- `GET /api/notifications` – NotificationBell (initial + polling).
- `GET /api/attendance` – Attendance page (and stats).
- `GET /api/daily-todos/*` – Dashboard today todos, team weekly todos.
- `GET /api/deadlines` – Social/designer calendars.
- `GET /api/pipeline` – Pipeline page (initial + polling).
- `GET /api/activity-logs` – Logs pages.
- `GET /api/posting-records/*` – Posting views.

### 7.2 Stream Routes (invocations = open connections × reconnects)

All under `src/app/api/*/stream/route.ts` or `user-stream`:

- notifications, activity-logs, deadlines, shoots, daily-todos, user-stream, attendance, posting-records, pipeline, clients.

### 7.3 Mutations (on user action; lower frequency)

- Auth: `api/auth/[...nextauth]`, register, change-password, mobile login.
- Clients: CRUD, close, reopen, assign-team, create-account, reset-password, posting-records, posting-schedule, stashed-reels.
- Shoots, reels, tasks, staff, teams, leave-requests, notifications (read/read-all), etc.

Ensuring **mutations invalidate caches** (e.g. Redis/dashboard stats) avoids stale data and can allow slightly longer cache TTLs on GETs, reducing redundant GET invocations.

---

## 8. Frontend Patterns – Quick Reference

| Pattern                       | Where                                                                                                                                   | Effect                                                           |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **EventSource (SSE)**         | Dashboard, NotificationBell, Pipeline, Calendar, Attendance, Logs, Today Todos, Weekly Todos, Posting tables, Designer/Social deadlines | One long-running serverless per connection; reconnects add more. |
| **Polling (setInterval)**     | Dashboard, NotificationBell, Pipeline, Weekly Todos (30s); Attendance (60s day check)                                                   | Regular API invocations when active.                             |
| **Multiple fetches on mount** | Dashboard (stats + shoots + clients + optional attendance), TeamProvider + Teams page                                                   | Several invocations per page load.                               |
| **cache: "no-store"**         | Dashboard, TeamContext, AttendanceCalendarCard                                                                                          | No HTTP cache; every request hits server.                        |
| **Fetch in dialogs/panels**   | Client/team inline panels, past-shoots drawer, posting tables                                                                           | Each open = one or more API calls.                               |

---

## 9. Recommended Action Plan

### Short term (reduce invocations quickly)

1. **SSE:**
   - Ensure **streams are only opened when the relevant view is mounted** (e.g. don’t open pipeline stream on dashboard).
   - Confirm all stream routes use **`maxDuration = 60`** (or higher on Pro). See [STREAMING_SSE.md](./STREAMING_SSE.md).

2. **Polling:**
   - Increase fallback polling interval from **30s to 60s** (or 120s) where UX allows.
   - **Pause polling** when tab is hidden (`document.hidden`) if not already.

3. **Cache:**
   - Replace **`cache: "no-store"`** with **`next: { revalidate: 60 }`** (or similar) for dashboard stats, teams list, and other non–real-time GETs where acceptable.
   - Ensure **Redis (or existing) caching** is applied and invalidated correctly for dashboard, clients, teams, shoots (see [REDIS_CACHING_PLAN.md](./REDIS_CACHING_PLAN.md)).

### Medium term (structural)

4. **Single dashboard API:**
   - Add **`GET /api/dashboard`** (or similar) that returns stats + shoots + clients in one response; dashboard page calls it once on load.

5. **Teams:**
   - Use **TeamProvider** as single source; avoid duplicate `/api/teams` from Teams page and team detail when data is already in context.

6. **Client-side cache:**
   - Introduce **SWR or TanStack Query** with deduping and short stale time to cut duplicate fetches across components.

### Long term (architecture)

7. **Real-time:**
   - Evaluate **Pusher/Ably** (or similar) for notifications and other real-time features so Next.js only publishes events; reduces long-lived serverless and reconnects.

8. **Batching:**
   - Where many small requests are made (e.g. “mark read” for several notifications), add a **batch** endpoint to reduce invocation count.

---

## 10. Checklist for New Features

When adding features that call the server:

- [ ] Prefer **one combined API** over several small GETs for the same view.
- [ ] Use **HTTP cache or revalidate** instead of `cache: "no-store"` unless data must be real-time.
- [ ] Prefer **targeted polling** (e.g. 60s+) over a new SSE if real-time is not critical.
- [ ] If adding SSE: open only when **the screen that needs it** is visible; close on unmount.
- [ ] Use **client-side deduplication** (SWR/React Query) for shared data.
- [ ] Invalidate **server-side cache** (Redis etc.) on mutations so GETs can safely use longer TTLs.

This audit, together with [STREAMING_SSE.md](./STREAMING_SSE.md), [PERFORMANCE_AUDIT.md](./PERFORMANCE_AUDIT.md), and [REDIS_CACHING_PLAN.md](./REDIS_CACHING_PLAN.md), should give a clear path to minimizing serverless function usage on Vercel while keeping the app responsive and correct.
