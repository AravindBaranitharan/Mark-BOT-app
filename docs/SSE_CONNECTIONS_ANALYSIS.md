# SSE Connections Analysis

**Summary:** The app uses **multiple concurrent SSE (EventSource) connections** per page. Connections are **lazy per route** (only when you navigate to that page) but **not lazy per section**—every component that uses SSE opens its connection as soon as it mounts. On dashboard and team pages this leads to **4–7 concurrent connections** at once.

---

## 1. Where SSE is used

| Location                                      | Endpoint                                             | When it opens                                                              |
| --------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------- |
| **Layout (DashboardLayout)**                  | `/api/notifications/stream`                          | When any page using the layout is open (dashboard, teams, calendar, etc.). |
| **Dashboard page**                            | `/api/clients/stream`                                | When dashboard mounts.                                                     |
| **Dashboard – AttendanceCalendarCard**        | `/api/attendance/stream?...`                         | When dashboard mounts (card is in tree).                                   |
| **Dashboard – TodayTodosCard**                | `/api/daily-todos/user-stream`                       | When dashboard mounts.                                                     |
| **Calendar page**                             | `/api/shoots/stream?...`                             | When `/calendar` is open.                                                  |
| **Attendance page**                           | `/api/attendance/stream?...`                         | When `/attendance` is open.                                                |
| **Pipeline page**                             | `/api/pipeline/stream?userId=...`                    | When `/pipeline` is open.                                                  |
| **Logs page**                                 | `/api/activity-logs/stream?...`                      | When `/logs` is open.                                                      |
| **Team page**                                 | `/api/teams/{teamId}/stream`                         | When `/teams/[id]` is open.                                                |
| **Team – TeamWeeklyTodos** (content-creation) | `/api/daily-todos/stream?teamId=...`                 | When team page with content-creation screen mounts.                        |
| **Team – TeamLogsSection**                    | `/api/activity-logs/stream?teamId=...`               | When team page with default or content-creation screen mounts.             |
| **Team – SocialMediaDeadlineCalendar**        | `/api/deadlines/stream?teamId=...`                   | When SMM or Designing team screen mounts.                                  |
| **Team – DesignerDeadlinesSection**           | `/api/deadlines/stream?teamId=...`                   | When Designing team screen mounts (same endpoint as calendar).             |
| **Team – DailyPostingListTable**              | `/api/posting-records/stream?managerId=...`          | When SMM screen mounts and table is in tree.                               |
| **Team – ClientPostingRecordsTable**          | `/api/posting-records/stream?clientId=...&month=...` | When inline client panel with posting table is open.                       |
| **Team – DesignerDailyPostingListTable**      | `/api/posting-records/stream?designerId=...`         | When Designing screen mounts and table is in tree.                         |
| **Team – ClientPostingCalendarView**          | `/api/posting-records/stream?clientId=...&month=...` | When that view is shown.                                                   |
| **Team logs page** `/teams/[id]/logs`         | `/api/activity-logs/stream?...`                      | When that page is open.                                                    |

---

## 2. Concurrent load by page

| Page                      | SSE connections                                                                                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard**             | **4:** notifications (layout) + clients + attendance card + today-todos card.                                                                                                                  |
| **Team (e.g. Designing)** | **6–7:** notifications + team stream + daily-todos stream + activity-logs stream + deadlines (calendar) + deadlines (DesignerDeadlinesSection) + posting-records (when table/view is mounted). |
| **Team (SMM)**            | Similar: notifications + team + daily-todos + activity-logs + deadlines + posting-records.                                                                                                     |
| **Calendar**              | 2: notifications + shoots.                                                                                                                                                                     |
| **Attendance**            | 2: notifications + attendance.                                                                                                                                                                 |
| **Pipeline**              | 2: notifications + pipeline.                                                                                                                                                                   |
| **Logs**                  | 2: notifications + activity-logs.                                                                                                                                                              |

So: **yes, there are concurrent SSE loads**, with the highest concurrency on **dashboard (4)** and **team detail (6–7)**.

---

## 3. Lazy loading behavior

- **Per-route (lazy):** Each connection is opened in a `useEffect` when the component that uses it mounts. So:
  - Shoots stream opens only when you go to `/calendar`.
  - Attendance stream (page) opens only when you go to `/attendance`.
  - Team stream opens only when you go to `/teams/[id]`.
- **Not lazy per section:**
  - On **dashboard**, the clients stream, attendance-card stream, and today-todos stream all start as soon as the dashboard page mounts (all three components are in the tree).
  - On a **team page**, team stream, weekly todos, logs section, deadline calendar, designer deadlines section, and posting table(s) all open as soon as that screen is rendered—no “open only when user scrolls to this section” or “open when user opens this panel.”

So the app **does lazy-load SSE by route** (navigate to page → then connections for that page), but it **does not** lazy-load by section or visibility (e.g. “open this stream only when the card is in view or the panel is expanded”).

---

## 4. Redundant connections

- **Designing team page:** Both **SocialMediaDeadlineCalendar** and **DesignerDeadlinesSection** open their own **`/api/deadlines/stream`** with the same `teamId` (and same `additionalTeamIds`). That is **two connections to the same logical stream** and can be consolidated (see recommendations).

---

## 5. Recommendations

### 5.1 Consolidate duplicate deadlines stream (high impact)

- **Problem:** On the Designing team screen, calendar and “My Deadlines” section each open a separate `/api/deadlines/stream` with the same params.
- **Fix:** Introduce a **shared deadlines SSE hook or context** for the team page that opens **one** `/api/deadlines/stream` and exposes data + subscribe/refresh. **SocialMediaDeadlineCalendar** and **DesignerDeadlinesSection** consume from that single stream (or from shared state updated by it) instead of each creating their own `EventSource`.
- **Files to touch:** e.g. a new `useDeadlinesStream(teamId, additionalTeamIds)` (or a small context) used by both components; then remove the internal `EventSource` from one or both and have them use the shared subscription.

### 5.2 Defer card/section streams until needed (medium impact)

- **Dashboard:** Consider opening **attendance** and **today-todos** streams only when the user scrolls the card into view (e.g. `IntersectionObserver`) or when the card is expanded, instead of on initial mount. This reduces concurrent connections on load.
- **Team page:** Similarly, consider opening **posting-records** stream only when the posting table or client panel is visible/expanded, and **activity-logs** only when the logs section is in view or expanded, if the UI allows it.

### 5.3 Keep notification stream global

- The single **notifications** stream in the layout is one connection for the whole app and is appropriate; no change needed unless you later move to a single multiplexed stream per session.

### 5.4 Optional: server-side multiplexing

- For a larger refactor, the server could expose **one** stream per session (e.g. `/api/session/stream`) and multiplex events (notifications, deadlines, team updates, etc.) over it. The client would open one connection and dispatch to the right handlers. This reduces connection count but requires API and client design changes.

---

## 6. Conclusion

- **Concurrent SSE:** Yes—dashboard has 4 connections, team pages 6–7.
- **Lazy loading:** Only by route (open when you navigate to the page). Not lazy by section or visibility.
- **Quick win:** Share one deadlines stream between **SocialMediaDeadlineCalendar** and **DesignerDeadlinesSection** on the Designing team page to remove one redundant connection and clarify ownership of the stream.
