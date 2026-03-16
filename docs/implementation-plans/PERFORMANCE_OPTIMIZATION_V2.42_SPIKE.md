# Performance Optimization – v2.42 CPU/Memory Spike

**Context:** After deploying v2.42 (commit `ae20b2cc`), Vercel Fluid **Active CPU** and **Provisioned Memory** increased sharply (from ~Jan 27), with a peak around Jan 29–30 and a new higher baseline through early February. This doc explains likely causes and lists applied and recommended optimizations.

---

## 1. Why the spike likely happened (justification)

v2.42 itself (see [changelog v2.42](../changelog/v2.42.md)) did **not** add new APIs or new polling; it focused on **UI** (expandable notifications, mobile responsiveness, memo fixes). The resource spike is therefore best explained by **how the app already uses serverless** and by **traffic/usage**, not by a single “v2.42 bug.”

### 1.1 SSE (Server-Sent Events) = long-lived serverless invocations

- Every **SSE stream** is a **long-running HTTP response**. On Vercel, that keeps a **Fluid (or serverless) function** alive for the whole connection.
- **Fluid Active CPU** = total CPU time of those functions; **Provisioned Memory** = memory × duration of those functions.
- The app opens **multiple SSE connections per page** (see [SSE_CONNECTIONS_ANALYSIS.md](./SSE_CONNECTIONS_ANALYSIS.md)):
  - **Dashboard:** 4 streams (notifications, clients, attendance, today-todos).
  - **Team page (e.g. Designing/SMM):** 6–7 streams (notifications, team, daily-todos, activity-logs, deadlines ×2, posting-records).
- More users or longer sessions on dashboard/team pages → more concurrent open streams → **higher CPU and memory duration** even if each stream is “light.”

### 1.2 Polling fallback multiplies API calls

- When SSE fails or is slow (e.g. cold start, network blip), several components **fall back to polling** (dashboard clients, pipeline tasks, notifications, weekly todos).
- Polling was **every 60 seconds** and started after **10 seconds** of SSE failure. So:
  - More cold starts or timeouts → more clients entering fallback → **many extra GET requests** (e.g. `/api/clients`, `/api/notifications`, `/api/daily-todos/stream`, etc.) every 60s per tab.
  - Each request is a new (or reused) serverless invocation → more CPU and memory usage.

### 1.3 Redundant SSE on Designing team

- On the **Designing team** screen, **SocialMediaDeadlineCalendar** and **DesignerDeadlinesSection** each open their own **`/api/deadlines/stream`** with the same params → **two connections** for the same data. That doubles the server-side cost for that screen.

### 1.4 Traffic and usage

- If deployment of v2.42 coincided with **more users**, **longer sessions**, or **more time on dashboard/team pages**, the existing design (many SSE + polling fallbacks) would naturally show a **step up** in CPU and memory in Vercel metrics.

**Summary:** The spike is **justified** by (1) many concurrent SSE streams per page, (2) polling fallbacks when SSE fails, (3) duplicate deadlines stream on the Designing team, and (4) possible increase in traffic or usage. v2.42 did not introduce new serverless patterns; it went out at a time when these factors showed up in the metrics.

---

## 2. Optimizations applied in code

### 2.1 Slower polling fallback (60s → 120s)

- **Goal:** When SSE has failed and we fall back to polling, reduce how often we hit the server.
- **Change:** Polling interval increased from **60s to 120s** in:
  - **Dashboard** (`src/app/dashboard/page.tsx`) – clients fallback
  - **Pipeline** (`src/app/pipeline/page.tsx`) – tasks fallback
  - **TeamWeeklyTodos** (`src/components/teams/team-weekly-todos.tsx`) – weekly todos fallback  
    (NotificationBell no longer uses SSE; see §2.3.)
- **Effect:** Fewer API invocations per user when on fallback (about half), so **lower CPU and memory** in those cases.

### 2.2 Later start of polling (10s → 15s)

- **Goal:** Give SSE more time to connect (e.g. after a cold start) so fewer users ever enter polling.
- **Change:** The delay before treating SSE as “failed” and starting the polling fallback increased from **10s to 15s** in the same four places as above.
- **Effect:** Fewer users switch to polling on slow connections or cold starts → **fewer polling-driven invocations**.

### 2.3 Notifications: no SSE, refresh-only (high impact for Fluid)

- **Goal:** Notifications are low frequency (~10/day); a long-lived SSE stream per user was consuming Fluid compute/memory for little benefit.
- **Change:** **NotificationBell** no longer opens `/api/notifications/stream`. It uses:
  - Initial fetch on mount (GET `/api/notifications`).
  - Polling every **3 minutes** when the tab is visible.
  - Refetch when the user opens the bell popover.
  - Toasts for new notifications are shown when a poll returns new unread items (e.g. task assignments).
- **Effect:** One fewer long-lived SSE connection per active user → **large reduction in Fluid CPU and memory**. GET `/api/notifications` is called only on load, every 3 min when visible, and when opening the bell.

**See also:** [SSE_REFRESH_ANALYSIS.md](./SSE_REFRESH_ANALYSIS.md) — analysis of **all** SSE connections with a recommendation per stream: keep SSE vs switch to refresh trigger to minimise Fluid CPU/memory.

---

## 3. Recommended next steps (not yet implemented)

### 3.1 Consolidate deadlines stream on Designing team (high impact)

- **Current:** Two separate `/api/deadlines/stream` connections (calendar + DesignerDeadlinesSection) with the same `teamId` / `additionalTeamIds`.
- **Change:** Introduce a **shared deadlines stream** (e.g. context or hook) that opens **one** connection and shares data with both the calendar and the “My Deadlines” section.
- **Effect:** One fewer long-lived stream per Designing team view → less CPU/memory duration. See [SSE_CONNECTIONS_ANALYSIS.md §5.1](./SSE_CONNECTIONS_ANALYSIS.md#51-consolidate-duplicate-deadlines-stream-high-impact).

### 3.2 Defer SSE until section is visible (medium impact)

- **Current:** All SSE for a page start when the page mounts (e.g. dashboard: clients, attendance, today-todos at once).
- **Change:** For cards/sections that are below the fold, open their SSE only when the section is in view (e.g. `IntersectionObserver`) or when the user expands the section.
- **Effect:** Fewer concurrent streams per session and less time with multiple streams open.

### 3.3 Reduce console logging in production (low impact)

- **Current:** Many `console.log` / `console.warn` calls in SSE and polling logic (dashboard, pipeline, notification-bell, weekly-todos, etc.).
- **Change:** Use a small logger that no-ops (or logs only in dev) when `process.env.NODE_ENV === "production"`, or strip logs in build. Avoid logging in hot paths (e.g. every SSE message).
- **Effect:** Slight reduction in CPU and log volume; mainly cleaner production logs.

## 4. Monitoring

- Keep an eye on **Vercel Usage / Fluid Active CPU** and **Fluid Provisioned Memory** after these changes.
- If you have **Vercel Analytics** or **Logs**, check for:
  - Repeated GETs to `/api/clients`, `/api/notifications`, `/api/daily-todos/*`, `/api/pipeline/*` (polling).
  - Long-running requests to `/api/*/stream` (SSE).
- After implementing the **shared deadlines stream**, expect a visible drop in stream count when users are on the Designing team page.

---

## 5. Summary

| Cause                          | Explanation                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------- |
| **Many SSE streams**           | 4–7 per page; each holds a serverless function open → high CPU/memory duration. |
| **Polling fallback**           | When SSE fails, 60s polling added many extra API calls.                         |
| **Duplicate deadlines stream** | Designing team opens two identical deadline streams.                            |
| **Traffic/usage**              | More or longer use of dashboard/team pages amplifies the above.                 |

| Change                         | Effect                                                             |
| ------------------------------ | ------------------------------------------------------------------ |
| Polling 60s → 120s             | ~50% fewer polling-driven API calls when on fallback.              |
| SSE failure wait 10s → 15s     | Fewer users enter polling; fewer unnecessary fallback invocations. |
| (Next) Shared deadlines stream | One fewer stream per Designing team view.                          |
| (Next) Defer SSE by visibility | Fewer concurrent streams and less time with multiple streams open. |

These steps should **reduce overall CPU and memory usage** and make the app more efficient under load. The spike after v2.42 is **justified** by the existing architecture and usage; the optimizations above address that architecture without requiring a single “smoking gun” in the v2.42 diff.
