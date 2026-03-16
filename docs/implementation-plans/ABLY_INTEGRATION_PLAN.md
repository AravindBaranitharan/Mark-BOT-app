# Ably Integration – Implementation Plan

This document is the implementation plan for integrating **Ably** as the real-time layer: replacing SSE streams and reducing or removing manual polling, while keeping cost the same or lower and improving latency.

**References:** [PUSHER_ABLY_SUPABASE_REALTIME_COMPARISON.md](./PUSHER_ABLY_SUPABASE_REALTIME_COMPARISON.md) (why Ably), [VERCEL_FLUID_STREAM_TIMEOUT_ANALYSIS.md](./VERCEL_FLUID_STREAM_TIMEOUT_ANALYSIS.md) (problem with current SSE).

---

## 1. Goals

1. **Replace all SSE stream routes** with Ably: no long-lived serverless connections, no timeouts, lower Fluid CPU/memory.
2. **Keep real-time (or better) UX:** Updates pushed via Ably so data reflects immediately when mutations happen.
3. **Centralize publish:** One place (alongside existing Redis `publish`) that also publishes to Ably so every mutation pushes to the frontend.
4. **Identify manual polling:** List where polling is used; replace with “GET once + Ably subscribe” where it makes sense, and confirm cost stays same or lower.

---

## 2. Current state summary

### 2.1 SSE streams (to be replaced by Ably)

| # | Stream endpoint | Used by | Redis channels (today) |
|---|-----------------|----------|------------------------|
| 1 | `/api/shoots/stream` | Calendar page | shoots:created, shoots:updated, shoots:deleted, shoots:status-changed, shoots:team:{id} |
| 2 | `/api/clients/stream` | Dashboard | clients:created, clients:updated, clients:deleted, clients:team:{id} |
| 3 | `/api/attendance/stream` | Attendance page, Dashboard AttendanceCalendarCard | attendance:user:{id}, attendance:all, attendance:{month}, attendance:date:{date} |
| 4 | `/api/daily-todos/user-stream` | Dashboard TodayTodosCard | todos:user:{userId}, todos:team:{id} |
| 5 | `/api/daily-todos/stream` | TeamWeeklyTodos | todos:team:{teamId}, todos:user:{id} |
| 6 | `/api/deadlines/stream` | DeadlinesStreamProvider (SMM + Designing) | deadlines:created, deadlines:updated, deadlines:deleted, deadlines:status-changed, deadlines:team:{id} |
| 7 | `/api/pipeline/stream` | Pipeline page | tasks:created, tasks:updated, tasks:deleted, tasks:status-changed, tasks:user:{id} |
| 8 | `/api/posting-records/stream` | DailyPostingListTable, ClientPostingRecordsTable, DesignerDailyPostingListTable, client/calendar views | posting-records:created, posting-records:updated, posting-records:manager:{id}, posting-records:client:{id}, etc. |
| 9 | `/api/activity-logs/stream` | Logs page, Team logs page, TeamLogsSection | activity-logs:new, activity-logs:team:{id} |
| 10 | `/api/teams/[id]/stream` | Team detail page | teams:{teamId} |

### 2.2 Manual polling (today)

| Location | What | Interval | Role |
|----------|------|----------|------|
| **Dashboard (clients)** | `pollingRef` → `fetchClients()` | 120s | **Fallback** when SSE fails (after 3 consecutive errors + 15s wait). |
| **Pipeline** | `fallbackInterval` → `pollTasks()` | 120s | **Fallback** when SSE fails. |
| **Team weekly todos** | `pollIntervalRef` → `fetchTodos()` | 120s | **Fallback** when SSE fails (when SSE closed after 15s). |
| **Notifications (NotificationBell)** | `setInterval` → `fetchNotifications()` | **3 min** | **Primary** (no SSE); refetch on bell open. |

With Ably in place:

- **Fallback polling** for clients, pipeline, and weekly todos can be **removed**: Ably is the primary real-time path; initial load is a single GET. No “SSE failed → poll” logic.
- **Notifications:** Today you only poll. You can add Ably for `notifications:user:{userId}` (publish from API when a notification is created) and then either **remove** the 3 min poll or keep a long interval (e.g. 5 min) as a safety net. That gives instant updates and same or fewer GETs → **same or lower cost, better UX**.

**Cost comparison (high level):**

- **Today:** SSE = long-lived serverless (timeouts, high Fluid cost) + fallback polling (extra GETs when SSE fails). Notifications = 3 min polling only.
- **With Ably:** Short GETs for initial data only; updates via Ably (no serverless connection hold). No fallback polling. Notifications: push via Ably + optional rare poll. **Result:** Large drop in Fluid cost; Ably free tier (6M msgs, 200 conn) is likely enough; total cost same or lower.

---

## 3. Architecture

### 3.1 Channel naming (keep same as Redis)

Use the **same channel names** as today so server and client logic stay consistent:

- Global: `shoots:created`, `shoots:updated`, `deadlines:created`, `todos:created`, `tasks:created`, `clients:created`, `activity-logs:new`, etc.
- Scoped: `shoots:team:{teamId}`, `deadlines:team:{teamId}`, `todos:user:{userId}`, `todos:team:{teamId}`, `tasks:user:{userId}`, `attendance:user:{userId}`, `attendance:all`, `posting-records:manager:{id}`, `posting-records:client:{id}`, `activity-logs:team:{teamId}`, `teams:{teamId}`, `notifications:user:{userId}`.

Ably channel names are strings; these are valid. Client subscribes to the channels it needs (e.g. one channel per “stream” view).

### 3.2 Server: publish to both Redis and Ably

- **Keep Redis publish** for now (used by cache invalidation and any server-side subscribers if you add them later). Add **Ably publish** in the same place so one mutation = one Redis publish + one Ably publish.
- **Centralize:** Create a small module (e.g. `src/lib/realtime.ts` or extend `src/lib/pubsub/index.ts`) that:
  - Exports `publishRealtime(channel: string, message: object)`.
  - Inside: calls existing `publish(channel, message)` (Redis) and, if `ABLY_API_KEY` is set, calls Ably REST API (or Ably server SDK) to publish the same message to that channel.
- **API routes:** Replace direct `publish(...)` with `publishRealtime(...)` (or call both from a single helper). No need to change the shape of payloads; Ably will carry the same JSON.

### 3.3 Client: GET once + Ably subscribe

- **Initial data:** Each screen/component does a **single GET** on mount (and when params change, e.g. month or teamId), same as today’s “initial” fetch in the stream routes. Use existing GET endpoints (e.g. `/api/shoots`, `/api/clients`, `/api/attendance`, etc.).
- **Updates:** Subscribe to the relevant Ably channel(s) for that screen. On message, merge the payload into state (same merge logic as today’s SSE `type: "update"` handlers). No EventSource, no long-lived request to your API.
- **Auth:** Ably supports token auth; for simplicity you can start with client-side key (Ably anon key or a key restricted to your app). For private per-user channels (e.g. `todos:user:{userId}`), use Ably token auth with your session so only that user can subscribe (recommended for production).

---

## 4. Implementation phases

### Phase 1 – Foundation (Ably server + client, one stream)

**4.1.1 Dependencies and env**

- Add Ably server SDK (e.g. `ably` on the server for publish; or use Ably REST API with `fetch` to avoid extra dependency).
- Add Ably client SDK (e.g. `ably` for React/JS) for the frontend.
- Env: `NEXT_PUBLIC_ABLY_API_KEY` (or `NEXT_PUBLIC_ABLY_CLIENT_KEY`) for the client; `ABLY_API_KEY` (server, for publish; keep secret). Use Ably dashboard to create an app and get keys.

**4.1.2 Server: realtime publish helper**

- Add `src/lib/realtime.ts` (or similar):
  - `publishRealtime(channel: string, message: object): Promise<void>`.
  - Implementation: call existing `publish(channel, message)` (Redis). If `process.env.ABLY_API_KEY` is set, call Ably to publish `message` to `channel` (same name). Use Ably REST (POST to `https://rest.ably.io/channels/{channel}/messages`) or the Ably Node SDK. On Ably error, log and do not throw (so Redis path still works if Ably is down).
- In **one** API route that today publishes to Redis for a stream (e.g. shoots), add a call to `publishRealtime` with the same channel and payload. Verify in Ably dashboard that messages appear when you trigger that action.

**4.1.3 Client: Ably provider + one screen**

- Create an Ably client singleton (or React context) that initializes with `NEXT_PUBLIC_ABLY_API_KEY`, only when the key exists.
- Pick **one** stream to migrate first (e.g. **Calendar → shoots**):
  - Calendar page: remove EventSource to `/api/shoots/stream`. Keep existing GET (or add a GET on mount with date range) for initial shoots. Subscribe to Ably channels: `shoots:created`, `shoots:updated`, `shoots:deleted`, `shoots:status-changed`, and `shoots:team:{teamId}` if you use team filter. On Ably message, apply the same merge logic as current SSE `type: "update"` (e.g. update/append/remove from state).
  - Ensure all API routes that mutate shoots call `publishRealtime` with the same channel names and payloads they currently send to Redis (shoots/route, shoots/[id]/route, shoots/[id]/status, shoots/[id]/postpone).
- Test: open Calendar, create/update a shoot from another tab or user; Calendar should update without refresh. No SSE connection to your API, no timeout.

**4.1.4 Checklist Phase 1**

- [ ] Ably app created; env vars set (client key public, server key secret).
- [ ] `publishRealtime()` implemented; used in all shoot-related publish call sites.
- [ ] Calendar page uses GET + Ably only; SSE removed for shoots.
- [ ] Optional: leave `/api/shoots/stream` in code but unused (or remove it in a later phase).

---

### Phase 2 – Migrate remaining streams

For each stream in §2.1 (except shoots, done in Phase 1):

1. **Server:** Ensure every API route that today calls `publish(...)` for that feature also calls `publishRealtime(...)` (or switch to a single `publishRealtime` that does both Redis + Ably). Prefer doing this in one place (e.g. realtime module that wraps Redis publish and adds Ably).
2. **Client:** In the component(s) that use that stream:
   - Remove `EventSource` and any SSE-specific state (reconnect counters, error timeouts).
   - Add initial fetch (GET) on mount and when params change.
   - Subscribe to the corresponding Ably channel(s); on message, update state (same logic as current SSE handler).
   - Remove fallback polling for that screen if any (e.g. dashboard clients, pipeline, team weekly todos).

**Suggested order (by impact / simplicity):**

1. **Clients** (dashboard) – one channel, one component.
2. **Attendance** (attendance page + dashboard card) – channels: attendance:user:{id}, attendance:all, etc.
3. **Daily todos user** (TodayTodosCard) – todos:user:{userId}, todos:team:{id}.
4. **Daily todos team** (TeamWeeklyTodos) – todos:team:{teamId}; remove SSE and fallback poll.
5. **Deadlines** (DeadlinesStreamProvider + consumers) – deadlines:* and deadlines:team:{id}.
6. **Pipeline** (pipeline page) – tasks:* and tasks:user:{id}; remove fallback poll.
7. **Posting records** (multiple components) – posting-records:* and scoped channels.
8. **Activity logs** (logs page, team logs, TeamLogsSection) – activity-logs:new, activity-logs:team:{id}.
9. **Teams** (team detail) – teams:{teamId}.

**Phase 2 checklist**

- [ ] All publish call sites use `publishRealtime` (or equivalent) so Ably receives every mutation.
- [ ] All client components that used SSE now use GET + Ably only; fallback polling removed where it was only for “SSE failed”.
- [ ] No remaining `EventSource` to your own stream API routes.

---

### Phase 3 – Notifications and polling

**3.1 Notifications**

- Today: NotificationBell polls every 3 min and refetches when opening the bell. Notifications are created in API routes (e.g. leave-requests approve, tasks, daily-todos) and published to `notifications:user:{userId}` on Redis.
- Add: When creating a notification, call `publishRealtime('notifications:user:' + userId, payload)`. In NotificationBell, subscribe to `notifications:user:{session.user.id}`. On Ably message, append/update state and optionally bump unread count / show toast. Then you can **remove** the 3 min polling or keep a long interval (e.g. 5 min) as backup. **Cost:** Fewer GETs, instant updates; Ably message count stays within free tier for typical notification volume.

**3.2 Other intervals**

- **Attendance page** `checkDayChange` (60s): keep as-is; it’s for “midnight rollover” logic, not data refresh.
- **useSafeSSEUpdates** interval: remove when all SSE is removed, or repurpose only if you still need a non-Ably queue processor.

**Phase 3 checklist**

- [ ] Notifications published to Ably; NotificationBell subscribes to user channel; 3 min poll removed or reduced.
- [ ] No remaining polling that was only “fallback when SSE failed”.

---

### Phase 4 – Cleanup and optional deprecation of SSE routes

- Remove or deprecate all `/api/*/stream` route handlers (or leave them returning 410 Gone) so no client can open them. This eliminates any remaining long-lived serverless invocations.
- Optionally: add a feature flag or env (e.g. `REALTIME_PROVIDER=ably`) so you can switch back to Redis-only (no Ably) for local/dev without Ably keys; in that case, clients would need a fallback to polling only. For production, use Ably.
- **Redis:** Keep Redis publish for cache invalidation and any server-side logic; only the “real-time delivery to browser” moves to Ably.

---

## 5. Where you use manual polling – and Ably’s effect

| Place | Current behavior | With Ably | Cost / UX |
|-------|------------------|-----------|-----------|
| **Dashboard clients** | SSE + 120s poll when SSE fails | GET once + Ably; no fallback poll | Fewer GETs, no SSE cost; same or lower cost. |
| **Pipeline** | SSE + 120s poll when SSE fails | GET once + Ably; no fallback poll | Same. |
| **Team weekly todos** | SSE + 120s poll when SSE fails | GET once + Ably; no fallback poll | Same. |
| **Notifications** | 3 min poll only (no SSE) | Ably push + optional 5 min safety poll | Instant updates; same or fewer GETs; Ably free tier enough. |

**Conclusion:** Using Ably for these screens **replaces** the need for “fallback” polling (so you can remove it) and for notifications lets you **replace** the 3 min poll with push. That keeps cost the same or lower (no Fluid for SSE, fewer or same GETs) and improves UX (immediate updates).

---

## 6. Ably message volume (sanity check)

- Each mutation (e.g. one shoot updated) → one publish to one or a few channels. Subscribers = users viewing that screen. Example: 1 message to `shoots:team:123` with 5 subscribers = 1 + 5 = 6 messages in Ably terms. Hundreds of mutations per day × a few channels × a few subscribers = order of 10k–100k messages/month for a small team. **Well under** 6M/month (Ably free). So free tier is enough; cost stays same or lower than current (no Fluid, no extra polling).

---

## 7. File and code touchpoints (summary)

**New**

- `src/lib/realtime.ts` – `publishToAbly(channel, message)` (server-only); called from `pubsub/publish()` so all existing API routes get Ably automatically.
- `src/contexts/ably-provider.tsx` – Ably client provider + `useAblyChannel` / `useAblyChannels` hooks.
- **Env (add to `.env` / Vercel):**
  - `ABLY_API_KEY` – Server key (secret); used in `realtime.ts` for publishing. Get from Ably dashboard → App → API Keys.
  - `NEXT_PUBLIC_ABLY_CLIENT_KEY` – Client key (public); used in browser for subscribing. Same app, “Publish” or “Subscribe” capability is enough for client.

**Server (publish)**

- Either: change all `publish(...)` call sites to `publishRealtime(...)`, or: in `src/lib/pubsub/index.ts`, make `publish()` also call Ably (so no change in API routes). Prefer one central place.

**Client (subscribe + initial fetch)**

- `src/app/calendar/page.tsx` – shoots.
- `src/app/dashboard/page.tsx` – clients (and remove polling fallback).
- `src/components/dashboard/attendance-calendar-card.tsx` – attendance.
- `src/app/attendance/page.tsx` – attendance.
- `src/components/dashboard/today-todos-card.tsx` – user todos.
- `src/components/teams/team-weekly-todos.tsx` – team todos (remove SSE + fallback poll).
- `src/contexts/deadlines-stream-context.tsx` (and consumers) – deadlines.
- `src/app/pipeline/page.tsx` – pipeline (remove fallback poll).
- Posting: `daily-posting-list-table.tsx`, `client-posting-records-table.tsx`, `client-posting-calendar-view.tsx`, `designer-daily-posting-list-table.tsx`.
- Logs: `src/app/logs/page.tsx`, `src/app/teams/[id]/logs/page.tsx`, `src/components/teams/team-logs-section.tsx`.
- `src/app/teams/[id]/page.tsx` – team stream.
- `src/components/notifications/notification-bell.tsx` – notifications (subscribe + remove or reduce poll).

**Remove or deprecate (Phase 4)**

- `src/app/api/shoots/stream/route.ts` and all other `**/stream/route.ts` under `api`.

---

## 8. Checklist (overall)

- [x] **Phase 1:** Ably keys (env), `publishToAbly` in `realtime.ts`; `pubsub/publish()` calls Ably; Calendar (shoots) on GET + Ably; AblyProvider + `useAblyChannel` / `useAblyChannels`.
- [x] **Phase 2 (partial):** Dashboard (clients), TodayTodosCard (user todos), Pipeline (tasks) migrated to GET + Ably; SSE and fallback polling removed for those screens.
- [x] **Phase 2 (remaining):** Attendance (page + card), TeamWeeklyTodos, DeadlinesStreamProvider, posting tables, activity-logs, team detail stream — all migrated to GET + Ably.
- [x] **Phase 3:** Notifications on Ably; poll reduced to 5 min backup.
- [x] **Phase 4:** All `/api/*/stream` routes deprecated (410 Gone).
- [ ] Confirm: Observability shows timeout rate and Fluid usage dropped.

**Implemented:** Full Ably migration as above. Set `ABLY_API_KEY` and `NEXT_PUBLIC_ABLY_CLIENT_KEY` in env to enable.

---

## 9. Additional Ably opportunities (audit) — implemented

These spots had **server-side publish** and now have **client subscribers** for real-time updates.

| Area | Channels | Where implemented | Notes |
|------|----------|--------------------|--------|
| **Leave requests** | `leave-requests:user:{userId}`, `leave-requests:updated` | (1) **Attendance page**: `useAblyChannels(["leave-requests:updated"], refetch)` when admin on Leave Requests tab. (2) **RequestStatusSection**: `useAblyChannel(\`leave-requests:user:${userId}\`, refetch)`. (3) **TeamDashboard**: `useAblyChannel(\`leave-requests:user:${userId}\`, fetchLeaveRequests)`. | Refetch on approve/reject. |
| **Reels** | `reels:client:{clientId}`, `reels:shoot:{shootId}` | (1) **ClientShootDrawer**: `useAblyChannel(\`reels:shoot:${shootId}\`, () => fetchReels(true))` when open. (2) **DailyPostingListTable**: `useAblyChannels` for each `reels:client:${id}` in `stashedReels`; handler refetches that client’s stashed reels. (3) **ClientInlinePanel**: `useAblyChannel(\`reels:client:${clientId}\`, fetchClient)`. | Refetch reels/client on create/update/delete. |
| **Clients list** | `clients:created`, `clients:updated`, `clients:deleted` | **`/clients` page**: `useAblyChannels(["clients:created", "clients:updated", "clients:deleted"], fetchClients)`. | List refetches when another user adds/edits/closes a client. |

**Not recommended / no channel yet**

- **Dashboard stats**: No publish on stats change; would require new channel and publish from stats-changing actions. Low priority.
- **Staff / users list**: No real-time channel for user list changes.
- **use-safe-sse-updates**: Only used by Calendar for shoots (debounce/queue during interaction). Name is legacy; no Ably change needed.

This plan gives you a step-by-step path to integrate Ably, replace SSE and unnecessary polling, and keep cost the same or lower while improving real-time behavior.
