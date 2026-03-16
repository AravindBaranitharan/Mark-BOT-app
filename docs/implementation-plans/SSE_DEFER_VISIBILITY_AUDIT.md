# SSE Defer-by-Visibility Audit

**Purpose:** This document lists every place in the app that opens an SSE (EventSource) connection and, for each, whether the stream is used by content that is **above the fold** (visible on initial load) or **below the fold** (requires scroll or opening a panel). Use it to decide **where** to implement “defer SSE until section is visible” before making code changes.

**Do not implement** “Defer SSE until section is visible” until you have reviewed this document and confirmed which sections should defer.

---

## 1. Layout / global (not section-specific)

| Location                     | Endpoint                    | Position                                                | Defer? | Notes                                                |
| ---------------------------- | --------------------------- | ------------------------------------------------------- | ------ | ---------------------------------------------------- |
| **DashboardLayout** (header) | `/api/notifications/stream` | Global – notification bell is in header, always visible | **No** | Single app-wide stream; always in view. No deferral. |

---

## 2. Dashboard page (`/dashboard`)

Typical layout: header → stats/cards → client list / attendance / today-todos (order may vary by role). Many dashboards show stats first, then cards in a vertical stack.

| Component                         | Endpoint                       | Typical position                                            | Defer?        | Notes                                                                                                                                          |
| --------------------------------- | ------------------------------ | ----------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard page** (main content) | `/api/clients/stream`          | Clients list often in first screen or just below            | **Review**    | If clients list is the first block, keep SSE on mount. If it’s below stats + other cards, consider deferring until clients section is in view. |
| **AttendanceCalendarCard**        | `/api/attendance/stream?...`   | Usually below stats; may be below the fold on small screens | **Candidate** | Card is often not in first viewport. Deferring until card is in view (e.g. `IntersectionObserver`) would reduce concurrent streams on load.    |
| **TodayTodosCard**                | `/api/daily-todos/user-stream` | Often mid-page; may be below the fold                       | **Candidate** | Same as attendance: defer until card enters viewport to reduce concurrent streams on load.                                                     |

**Summary for dashboard:** Notifications stream = no defer. Clients stream = review based on your actual layout (if below fold → defer). Attendance and Today Todos cards = **good candidates** for “open SSE when section is visible.”

---

## 3. Team page – Content Creation screen (`/teams/[id]` for SMM / Designing)

Layout: Team header → stats → various sections (client inventory, calendar, weekly todos, logs, etc.). Order and visibility depend on team type (SMM vs Designing) and screen size.

| Component                         | Endpoint                                             | Typical position                                                    | Defer?        | Notes                                                                                                                                                                                                                        |
| --------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Team page** (root)              | `/api/teams/{teamId}/stream`                         | N/A – page-level                                                    | **No**        | Needed for member updates; page is already focused. Keep on mount.                                                                                                                                                           |
| **TeamWeeklyTodos**               | `/api/daily-todos/stream?teamId=...`                 | Often in first or second section; may be below fold on busy screens | **Review**    | If “Weekly Team Tasks” is above the fold, keep on mount. If it’s far down, consider defer until section visible.                                                                                                             |
| **TeamLogsSection**               | `/api/activity-logs/stream?teamId=...`               | Usually lower on the page (logs section)                            | **Candidate** | Logs are often below the fold. Defer until logs section is in view.                                                                                                                                                          |
| **SocialMediaDeadlineCalendar**   | `/api/deadlines/stream?teamId=...`                   | Calendar section – often mid-page or below                          | **Review**    | Depends on layout. If calendar is above the fold, keep on mount; if below, defer.                                                                                                                                            |
| **DesignerDeadlinesSection**      | (After consolidation: uses shared stream)            | “My Deadlines” panel – often right column or below calendar         | **N/A**       | Will use shared deadlines stream; no separate defer decision.                                                                                                                                                                |
| **DailyPostingListTable** (SMM)   | `/api/posting-records/stream?managerId=...`          | Posting table – can be main content or in a tab/section             | **Candidate** | If table is below the fold or inside a tab, defer until that section/tab is visible or selected.                                                                                                                             |
| **DesignerDailyPostingListTable** | `/api/posting-records/stream?designerId=...`         | Similar to SMM                                                      | **Candidate** | Same as above.                                                                                                                                                                                                               |
| **ClientPostingRecordsTable**     | `/api/posting-records/stream?clientId=...&month=...` | Inside **inline client panel** – only when user opens a client      | **Candidate** | Panel is not visible until user clicks a client. **Strong candidate**: open this SSE only when the inline client panel is open (already conditional on `clientId`; ensure SSE is not opened until panel is mounted/visible). |
| **ClientPostingCalendarView**     | `/api/posting-records/stream?clientId=...&month=...` | Same – inside client panel                                          | **Candidate** | Same as ClientPostingRecordsTable; open only when that view is active/visible.                                                                                                                                               |

**Summary for team page:** Team stream = no defer. Weekly Todos = review. Logs section, posting tables, and client-panel streams = **good candidates** for defer (open when section or panel is visible/active).

---

## 4. Full-page routes (single main content)

On these pages, the main content is the whole view; there is no “below the fold” section that has its own SSE. The only split is layout (e.g. header) vs page content.

| Page                             | Component | Endpoint                          | Position          | Defer? | Notes                                                     |
| -------------------------------- | --------- | --------------------------------- | ----------------- | ------ | --------------------------------------------------------- |
| **Calendar**                     | Page      | `/api/shoots/stream?...`          | Full page content | **No** | Page is dedicated to calendar; content is above the fold. |
| **Attendance**                   | Page      | `/api/attendance/stream?...`      | Full page content | **No** | Same.                                                     |
| **Pipeline**                     | Page      | `/api/pipeline/stream?userId=...` | Full page content | **No** | Same.                                                     |
| **Logs**                         | Page      | `/api/activity-logs/stream?...`   | Full page content | **No** | Same.                                                     |
| **Team logs** `/teams/[id]/logs` | Page      | `/api/activity-logs/stream?...`   | Full page content | **No** | Same.                                                     |

**Summary:** No deferral recommended for these; the stream serves the primary content that is visible on load.

---

## 5. Summary table (for your review)

| #   | Page / Area     | Component / Source                                    | Endpoint                                   | Defer recommendation                                        |
| --- | --------------- | ----------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------- |
| 1   | Layout          | NotificationBell                                      | `/api/notifications/stream`                | **No** – always in view                                     |
| 2   | Dashboard       | Page (clients)                                        | `/api/clients/stream`                      | **Review** – depends if clients block is above fold         |
| 3   | Dashboard       | AttendanceCalendarCard                                | `/api/attendance/stream`                   | **Yes** – candidate (often below fold)                      |
| 4   | Dashboard       | TodayTodosCard                                        | `/api/daily-todos/user-stream`             | **Yes** – candidate (often below fold)                      |
| 5   | Team            | Page                                                  | `/api/teams/{teamId}/stream`               | **No** – page-level                                         |
| 6   | Team            | TeamWeeklyTodos                                       | `/api/daily-todos/stream?teamId=...`       | **Review** – depends on section position                    |
| 7   | Team            | TeamLogsSection                                       | `/api/activity-logs/stream?teamId=...`     | **Yes** – candidate (logs often below fold)                 |
| 8   | Team            | SocialMediaDeadlineCalendar                           | `/api/deadlines/stream`                    | **Review** – depends on calendar position                   |
| 9   | Team            | DailyPostingListTable / DesignerDailyPostingListTable | `/api/posting-records/stream?...`          | **Yes** – candidate (table may be below fold or in tab)     |
| 10  | Team            | ClientPostingRecordsTable / ClientPostingCalendarView | `/api/posting-records/stream?clientId=...` | **Yes** – strong candidate (only when client panel is open) |
| 11  | Calendar page   | Page                                                  | `/api/shoots/stream`                       | **No** – full page content                                  |
| 12  | Attendance page | Page                                                  | `/api/attendance/stream`                   | **No** – full page content                                  |
| 13  | Pipeline page   | Page                                                  | `/api/pipeline/stream`                     | **No** – full page content                                  |
| 14  | Logs page       | Page                                                  | `/api/activity-logs/stream`                | **No** – full page content                                  |
| 15  | Team logs page  | Page                                                  | `/api/activity-logs/stream`                | **No** – full page content                                  |

---

## 6. Implementation notes (after you approve)

- **Defer mechanism:** Use `IntersectionObserver` on the section’s container (e.g. the card or the section wrapper). When `isIntersecting` becomes true, start the SSE; when the component unmounts or the section is no longer visible for a while, you may optionally close the stream (or keep it open for a short period to avoid flapping).
- **Client panel streams (e.g. ClientPostingRecordsTable):** These are already gated by `clientId` and panel visibility. Ensure the SSE is only created when the panel is actually rendered/visible, not preloaded.
- **Review** rows: Decide based on your real layout (e.g. run the app and note which sections are above the fold on desktop and mobile). Mark them as **Yes** (defer) or **No** (keep on mount) before implementing.

Once you have reviewed this document and (optionally) updated the “Defer?” column for the **Review** rows, you can proceed with implementing “Defer SSE until section is visible” only for the sections you approved.
