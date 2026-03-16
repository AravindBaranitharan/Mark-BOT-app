# SSE vs Refresh-Trigger Analysis

**Goal:** For every SSE connection in the app, determine whether **real-time push (SSE)** is required or whether a **refresh trigger** (polling, refetch on open/focus) would be sufficient to minimise Fluid CPU and Fluid memory while keeping UX acceptable.

**Context:** Each open SSE = one long-lived serverless invocation (up to `maxDuration = 60`). More concurrent streams per user → higher Fluid usage. Switching to refresh means short GET requests instead of held-open connections.

---

## 1. Summary table

| #   | Endpoint                       | Used by                           | Typical update frequency        | SSE required? | Recommendation                                                        |
| --- | ------------------------------ | --------------------------------- | ------------------------------- | ------------- | --------------------------------------------------------------------- |
| 1   | `/api/notifications/stream`    | NotificationBell                  | ~10/day                         | **No**        | **Done:** Already switched to refresh (3 min poll + refetch on open). |
| 2   | `/api/clients/stream`          | Dashboard                         | Occasional (create/edit client) | **No**        | **Switch to refresh.**                                                |
| 3   | `/api/pipeline/stream`         | Pipeline page                     | Moderate (task moves, creates)  | **Optional**  | **Consider refresh** (e.g. 1–2 min poll or on focus).                 |
| 4   | `/api/daily-todos/stream`      | Team weekly todos                 | Moderate (todos CRUD)           | **No**        | **Switch to refresh.**                                                |
| 5   | `/api/daily-todos/user-stream` | Dashboard TodayTodosCard          | Same                            | **No**        | **Switch to refresh.**                                                |
| 6   | `/api/deadlines/stream`        | Calendar + Designer section       | Low (deadline CRUD)             | **No**        | **Switch to refresh.**                                                |
| 7   | `/api/shoots/stream`           | Calendar page                     | Low–moderate                    | **No**        | **Switch to refresh.**                                                |
| 8   | `/api/attendance/stream`       | Attendance page + Dashboard card  | Low (daily check-in, leave)     | **No**        | **Switch to refresh.**                                                |
| 9   | `/api/posting-records/stream`  | SMM/Designer tables, client views | Moderate when scheduling        | **No**        | **Switch to refresh.**                                                |
| 10  | `/api/activity-logs/stream`    | Logs page, team logs section      | Can be frequent (many users)    | **No**        | **Switch to refresh.**                                                |
| 11  | `/api/teams/[id]/stream`       | Team page                         | Very low (members_updated only) | **No**        | **Switch to refresh.**                                                |

**Conclusion:** None of the current streams **strictly require** sub-minute real-time push for core UX. All can be replaced with **refresh triggers** (initial fetch + polling when tab visible and/or refetch on open/focus) to significantly reduce Fluid load.

---

## 2. Per-stream analysis

### 2.1 `/api/notifications/stream`

- **Used by:** NotificationBell (in layout on every dashboard-layout page).
- **Data:** Initial notification list + push of new notifications.
- **Update pattern:** Event-driven (pubsub). New notifications are infrequent (~10/day).
- **SSE required?** **No.** Users do not need instant delivery; 3–5 min polling or refetch on opening the bell is sufficient.
- **Status:** **Already replaced** with refresh (3 min poll + refetch when opening popover). No SSE from client.
- **Fluid impact:** One long-lived connection per user removed.

---

### 2.2 `/api/clients/stream`

- **Used by:** Dashboard page (client inventory list).
- **Data:** Client list; updates on create/update/delete (pubsub: `clients:created`, `clients:updated`, `clients:deleted`).
- **Update pattern:** Occasional. Client list changes when staff add/edit/deactivate clients, not every second.
- **SSE required?** **No.** Refreshing on mount and every 3–5 minutes when tab visible (or on window focus) is enough. Optional: refetch when user returns to dashboard route.
- **Recommendation:** **Switch to refresh.** Use GET `/api/clients` on mount, then e.g. 3–5 min poll when `!document.hidden`, and optionally on `visibilitychange` when tab becomes visible.
- **Fluid impact:** Removes one SSE per user on dashboard.

---

### 2.3 `/api/pipeline/stream`

- **Used by:** Pipeline page (Kanban tasks).
- **Data:** Tasks for the user; updates on create/update/delete/status-change (pubsub).
- **Update pattern:** Can be moderate when several people move cards or add tasks.
- **SSE required?** **Nice to have** for “see others’ moves immediately,” but not strictly required. Many teams work with 1–2 min delay without issue.
- **Recommendation:** **Consider refresh.** Option A: Poll every 1–2 minutes when tab visible. Option B: Refetch on window/tab focus so when user returns they see latest. Option C: Keep SSE only if you explicitly want sub-minute multi-user sync and accept the Fluid cost.
- **Fluid impact:** One SSE per user on pipeline page. Replacing with 1–2 min poll removes that long-lived connection.

---

### 2.4 `/api/daily-todos/stream` (team)

- **Used by:** TeamWeeklyTodos on team pages (e.g. Content Creation, Designing).
- **Data:** Daily todos for the team; updates on create/update/delete (pubsub: `todos:team:*`, `todos:user:*`).
- **Update pattern:** Moderate (todos added/updated during the day).
- **SSE required?** **No.** Refreshing when the section is visible or every 2–3 minutes when on that page is sufficient.
- **Recommendation:** **Switch to refresh.** Initial fetch (or use existing GET) + poll every 2–3 min when tab visible; optionally refetch when user opens the weekly-todos panel/dialog.
- **Fluid impact:** One SSE per user on team page with weekly todos.

---

### 2.5 `/api/daily-todos/user-stream`

- **Used by:** TodayTodosCard on the dashboard.
- **Data:** Today’s todos for the current user (same pubsub as above).
- **Update pattern:** Same as team todos; moderate.
- **SSE required?** **No.** Dashboard card can refresh on load and every 2–3 min or on tab focus.
- **Recommendation:** **Switch to refresh.** GET on mount + 2–3 min poll when visible (and optionally on visibility change).
- **Fluid impact:** One SSE per user on dashboard.

---

### 2.6 `/api/deadlines/stream`

- **Used by:** SocialMediaDeadlineCalendar and DesignerDeadlinesSection (Designing team; already shared via DeadlinesStreamProvider so one connection for both).
- **Data:** Deadlines for team(s); updates on create/update/status/delete (pubsub).
- **Update pattern:** Low. Deadlines are created/updated occasionally, not in real time by many users at once.
- **SSE required?** **No.** Refresh when the section is in view or when user switches to the Designing tab, plus a 3–5 min poll when visible, is enough.
- **Recommendation:** **Switch to refresh.** One shared “deadlines for this team” fetch + poll every 3–5 min when tab visible (and optionally when user opens the calendar or My Deadlines section). Removes the need for the shared SSE context entirely.
- **Fluid impact:** Removes one (shared) SSE per user on Designing team page.

---

### 2.7 `/api/shoots/stream`

- **Used by:** Calendar page.
- **Data:** Shoots in date range; updates on shoot create/update/delete (pubsub).
- **Update pattern:** Low–moderate. Shoots are created/scheduled, not edited every second.
- **SSE required?** **No.** Calendar view is fine with data refreshed on load and every 3–5 min or when user changes month/range.
- **Recommendation:** **Switch to refresh.** GET on mount and when date range changes; optional 3–5 min poll when tab visible.
- **Fluid impact:** One SSE per user on calendar page.

---

### 2.8 `/api/attendance/stream`

- **Used by:** Attendance page (full) and AttendanceCalendarCard on dashboard.
- **Data:** Attendance and leave for user(s)/month or date; updates on punch/leave (pubsub).
- **Update pattern:** Low. Typically a few events per day per user (check-in, check-out, leave requests).
- **SSE required?** **No.** Refresh on load and when switching month/date; optional 2–3 min poll when tab visible. No need for instant push.
- **Recommendation:** **Switch to refresh.** Same pattern: initial fetch + poll when visible or refetch on open/focus.
- **Fluid impact:** One SSE on attendance page and one on dashboard when the card is mounted. Both can be removed.

---

### 2.9 `/api/posting-records/stream`

- **Used by:** DailyPostingListTable (managerId), DesignerDailyPostingListTable (designerId), ClientPostingRecordsTable and ClientPostingCalendarView (clientId + month).
- **Data:** Posting records; updates on create/update/status (pubsub).
- **Update pattern:** Moderate when someone is scheduling posts; otherwise low.
- **SSE required?** **No.** Refreshing when the table/view is opened or when user changes month, plus a 2–3 min poll when that section is visible, is sufficient.
- **Recommendation:** **Switch to refresh.** Fetch when the component mounts (or when manager/client/month changes) and poll every 2–3 min while tab visible; optionally refetch when user opens the panel or switches tab.
- **Fluid impact:** One or more SSEs per team page when SMM/Designing views and client panels are open. All can be replaced with GETs.

---

### 2.10 `/api/activity-logs/stream`

- **Used by:** Logs page (full) and TeamLogsSection on team pages.
- **Data:** Activity log entries; new entries pushed via pubsub.
- **Update pattern:** Can be frequent when many users perform actions; still “log stream” not “critical real-time UI.”
- **SSE required?** **No.** Logs are observational. Polling every 1–2 minutes when the logs view is visible is acceptable; users do not need second-level latency.
- **Recommendation:** **Switch to refresh.** Initial fetch + 1–2 min poll when tab visible (and when user opens logs section if deferred).
- **Fluid impact:** One SSE on logs page and one on team page when logs section is in tree. Both removed.

---

### 2.11 `/api/teams/[id]/stream`

- **Used by:** Team page (team detail).
- **Data:** Only `members_updated` events; client refetches team (e.g. `fetchTeam()`) on message.
- **Update pattern:** Very low. Fires only when members are added/removed from the team.
- **SSE required?** **No.** Refreshing team data on mount and when user focuses the tab (or every 3–5 min) is more than enough.
- **Recommendation:** **Switch to refresh.** Remove EventSource; call existing team fetch on mount and on visibility change (or 3–5 min interval when tab visible).
- **Fluid impact:** One SSE per user on any team detail page removed.

---

## 3. Recommended refresh patterns (no SSE)

Use one or more of these patterns per feature:

1. **Initial fetch:** On mount, call existing GET API (or the same query the stream’s “initial” payload uses).
2. **Poll when visible:** `setInterval` (e.g. 2–5 min) that runs only when `!document.hidden`.
3. **Refetch on focus:** On `visibilitychange`, if `document.visibilityState === 'visible'`, refetch (and optionally debounce).
4. **Refetch on user action:** When user opens a panel, switches tab, or changes date/month, refetch (already common in many places).

No long-lived connection; only short GET requests. Fluid usage drops because no stream holds a serverless function open.

---

## 3.5 Trigger-only refresh (no polling)

**Idea:** Remove the concept of polling entirely. Data (or the section) refreshes **only when something triggers it**, not on a timer.

**Triggers that can replace polling:**

1. **After a mutation**  
   When the current user does something that changes the data (e.g. adds a client, creates a todo, moves a task), the mutation handler already runs. After success, call the refetch for that section/list. Example: “Client created” → `fetchClients()` so the client list updates immediately for the person who added it. **No polling needed for that.**

2. **Tab/window focus**  
   When the user switches back to the tab (`visibilitychange` → `document.visibilityState === 'visible'`), refetch the data for the current page/section. So if someone else added a client while they were in another tab, they see it when they come back. This is **trigger-based**, not polling.

3. **Route/section mount**  
   When the user navigates to a page (e.g. dashboard, pipeline), the component mounts and does its initial fetch. When they open a section or panel (e.g. “Weekly todos” drawer), refetch that section’s data. Again **trigger-based**.

4. **Explicit “Refresh”**  
   Optional: keep a “Refresh” button that calls the refetch. Still a trigger.

**What we do _not_ do:** No `setInterval` that calls the API every N minutes. No polling.

---

## 4. Performance and UX: brutal honesty (trigger-only, no polling)

### 4.1 Performance

- **Better than polling.**  
  With trigger-only refresh you only issue GETs when:
  - The user just did something that changes the data (mutation → refetch),
  - The user came back to the tab (focus → refetch),
  - The user navigated or opened a section (mount/open → refetch).

  So you **stop unnecessary polling**: no repeated requests when nothing changed and nobody is looking. Fewer API calls, fewer serverless invocations, **lower Fluid CPU and memory**. So yes: for performance, **trigger-only is better than polling**.

### 4.2 User experience — honest trade-off

- **Same user, same session**
  - They add a client → you refetch after the mutation → they see the new client.
  - They navigate to dashboard → you refetch on mount → they see current data.
  - They switch back to the tab → you refetch on focus → they see others’ changes.  
    So for the person doing the action and for when they “re-engage” (focus, navigate), **UX is fine.**

- **Other user’s changes (multi-user / multi-tab)**
  - User B adds a client. User A has the dashboard open and is **just looking** at it, not refocusing or navigating.
  - With **no polling and no SSE**, User A will **not** see the new client until they:
    - Refocus the tab,
    - Navigate away and back to dashboard,
    - Or do something else that triggers a refetch (e.g. open a section that refetches).
      So there is a **staleness window**: until a trigger happens, the view can be stale.

  For things like **clients, todos, deadlines, attendance, logs**, that’s usually acceptable: changes aren’t every second, and “see it when I come back or when I do something” is good enough for most internal tools.

  For **pipeline Kanban** with two people moving cards at the same time, the other person won’t see moves until they refocus or navigate. So you give up “instant” multi-user sync. Many teams are fine with “I see updates when I come back to the tab”; some will notice it’s not real-time. It’s a **conscious trade-off**, not a bug.

- **Forgotten tab**  
  If User A leaves the dashboard open for hours and never refocuses, their data stays old until they interact. As soon as they click back on the tab, you refetch. So you’re not wasting requests on a tab nobody is looking at. **Good for performance and UX** (fresh data exactly when they need it).

### 4.3 Verdict

- **Yes, you can totally remove polling** and rely only on triggers (mutation success, tab focus, route/section mount, optional Refresh button).
- **Performance:** Better. No unnecessary GETs; lower Fluid.
- **UX:** Slightly less “live” for multi-user: others’ updates appear on refocus/navigate/mutation, not the instant they happen. For most of your screens (clients, todos, deadlines, attendance, logs), that’s **okay**. For pipeline, it’s a trade-off you can accept if reducing Fluid is the priority.

So: **trigger-only refresh is okay** — and better for performance — as long as you’re explicit that “updates from others appear when I refocus or navigate,” not “every change appears the second it happens.”

---

## 5. Implementation priority (by Fluid impact)

Rough order to tackle (highest impact first, given where users spend time):

1. **Dashboard:** Clients + Attendance card + Today todos → all to refresh. (3 SSEs removed per user on dashboard.)
2. **Team page:** Team stream + daily-todos stream + activity-logs stream + deadlines (shared) + posting-records → all to refresh. (4–5 SSEs removed per user on team page.)
3. **Pipeline:** Pipeline stream → refresh or 1–2 min poll. (1 SSE removed.)
4. **Calendar:** Shoots stream → refresh. (1 SSE removed.)
5. **Attendance page:** Attendance stream → refresh. (1 SSE removed.)
6. **Logs page:** Activity-logs stream → refresh. (1 SSE removed.)
7. **Team logs page:** Same activity-logs stream → refresh.

After all: **no** persistent SSE connections for these features; only GETs on a schedule or trigger. Fluid CPU and memory should drop substantially.

---

## 6. Optional: keep one SSE for “real-time feel”

If you want to keep **one** stream for perceived real-time (e.g. pipeline Kanban), you could:

- Convert **everything else** to refresh as above.
- Keep **only** `/api/pipeline/stream` (or one other) as SSE for multi-user drag-and-drop feel.

That still removes the vast majority of Fluid load while preserving one live channel where it matters most.

---

## 7. Files to change (by stream)

| Stream             | Client files to change                                                                                                                                                                                                                                       | API route                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| clients            | `src/app/dashboard/page.tsx`                                                                                                                                                                                                                                 | `src/app/api/clients/stream/route.ts` (can leave for now or remove later) |
| pipeline           | `src/app/pipeline/page.tsx`                                                                                                                                                                                                                                  | `src/app/api/pipeline/stream/route.ts`                                    |
| daily-todos (team) | `src/components/teams/team-weekly-todos.tsx`                                                                                                                                                                                                                 | `src/app/api/daily-todos/stream/route.ts`                                 |
| daily-todos (user) | `src/components/dashboard/today-todos-card.tsx`                                                                                                                                                                                                              | `src/app/api/daily-todos/user-stream/route.ts`                            |
| deadlines          | `src/contexts/deadlines-stream-context.tsx`, `src/components/social-media/social-media-deadline-calendar.tsx`, `src/components/designers/designer-deadlines-section.tsx`                                                                                     | `src/app/api/deadlines/stream/route.ts`                                   |
| shoots             | `src/app/calendar/page.tsx`                                                                                                                                                                                                                                  | `src/app/api/shoots/stream/route.ts`                                      |
| attendance         | `src/app/attendance/page.tsx`, `src/components/dashboard/attendance-calendar-card.tsx`                                                                                                                                                                       | `src/app/api/attendance/stream/route.ts`                                  |
| posting-records    | `src/components/social-media/daily-posting-list-table.tsx`, `src/components/designers/designer-daily-posting-list-table.tsx`, `src/components/social-media/client-posting-records-table.tsx`, `src/components/social-media/client-posting-calendar-view.tsx` | `src/app/api/posting-records/stream/route.ts`                             |
| activity-logs      | `src/app/logs/page.tsx`, `src/app/teams/[id]/logs/page.tsx`, `src/components/teams/team-logs-section.tsx`                                                                                                                                                    | `src/app/api/activity-logs/stream/route.ts`                               |
| teams              | `src/app/teams/[id]/page.tsx`                                                                                                                                                                                                                                | `src/app/api/teams/[id]/stream/route.ts`                                  |

SSE API routes can remain in the codebase (unused) until you are ready to delete them, or be removed once the client no longer calls them.
