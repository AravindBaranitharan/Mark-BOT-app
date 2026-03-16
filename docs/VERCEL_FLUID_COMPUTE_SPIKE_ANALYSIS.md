# Vercel Fluid Compute Spike – Analysis & Fixes (Post v2.42)

**Context:** After the v2.42 release (January 25, 2026) and deploy, Vercel Fluid Compute usage spiked sharply from ~0–minimal hours (Jan 22–26) to peaks of **~200+ hours per day** (Jan 29–30), with continued high usage (~40–140 hours) through early February. Total shown: **1,157 GB-Hrs**.

This document analyses **v2.42 and all later releases (v2.43–v2.52)**, what likely drives Fluid compute, and what to fix or verify.

---

## 1. What v2.42 Changed (Changelog Summary)

v2.42 (Jan 25, 2026) did **not** add new API routes or new SSE endpoints. It focused on:

| Area                      | Changes                                                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Notifications**         | Expand/collapse for long messages; no new network or SSE logic.                                                                                                                                                          |
| **Mobile responsiveness** | Social Media Marketing and Designing team screens: responsive layout, horizontal scroll for calendars, responsive padding/text.                                                                                          |
| **Calendar view**         | DateCell/EventCard memo: added `assigneeId` and `assigneeName` to comparison; DateCell key enhanced to include event IDs and assignee IDs; **removed `events` from `dateCellData` useMemo dependency array** (lint fix). |
| **Deadline calendar**     | TypeScript fix for `dueDate` (string vs Date) in `social-media-deadline-calendar.tsx`.                                                                                                                                   |
| **UI**                    | Card padding, responsive typography, daily posting list and client inventory responsive tweaks.                                                                                                                          |

**Files touched:**  
`notification-list.tsx`, `calendar-view.tsx`, `social-media-marketing-team-screen.tsx`, `designing-team-screen.tsx`, `daily-posting-list-section.tsx`, `client-inventory-section.tsx`, `designer-client-inventory-section.tsx`, `social-media-deadline-calendar.tsx`.

---

## 2. Releases After v2.42 – Impact on Fluid Compute

Changelogs from **v2.43 through v2.52** were reviewed (there is **no v2.47** in the changelog set). The following releases **add or change SSE/stream usage** or **add APIs** that can affect compute. Others (caching, bug fixes, UI) are noted briefly.

| Release   | Date       | SSE / stream / API impact                                                                                                                                                                                                                                                                                                                                                                                                              | Likely effect on compute                                                                                                                                                                                                                                                                                                                 |
| --------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **v2.43** | Jan 27     | New GET `/api/clients/[id]/stashed-reels`; `useSocialMediaAccess` 5‑min cache; lazy-load reels on expand. Removed uncached access checks.                                                                                                                                                                                                                                                                                              | **Reduce** – fewer duplicate API calls; changelog states “Significant reduction in Vercel Functions CPU time”. Unlikely to have caused spike.                                                                                                                                                                                            |
| **v2.44** | **Jan 28** | **Dashboard: two new SSE consumers.** (1) **AttendanceCalendarCard** subscribes to **`/api/attendance/stream`**. (2) **TodayTodosCard** uses **`GET /api/daily-todos/user-stream`** (new endpoint) instead of 30s polling. Calendar: polling removed, SSE-only; date range extended. Dashboard clients: incremental SSE updates (no full fetch on every update). Attendance stream: safe keep-alive to avoid controller closed errors. | **High impact – likely major contributor.** Every **dashboard** load can now open **4 streams**: clients, notifications, **attendance**, **daily-todos/user-stream**. Previously: 2 (clients + notifications). Doubling stream count per dashboard view directly increases connection-hours. Spike in chart rises sharply around Jan 28. |
| **v2.45** | Jan 29     | Redis caching for activity-logs, deadlines, attendance, clients, teams, notifications, reels, posting counter, manager/designer clients, leave-requests. Dashboard: single parallel load (stats, shoots, clients, attendance); no duplicate `fetchClients()` on SSE connect.                                                                                                                                                           | **Reduce** – cache hits and fewer DB calls; no new streams. May have slightly reduced compute after deploy.                                                                                                                                                                                                                              |
| **v2.46** | Jan 29     | Deadline sheet fixes, PATCH status fix, “Remove client” with cache invalidation. No new stream routes.                                                                                                                                                                                                                                                                                                                                 | **Neutral** – no change to stream count or polling.                                                                                                                                                                                                                                                                                      |
| **v2.48** | Jan 25\*   | **maxDuration = 60** on all 10 stream routes; attendance page **interval leak fix** (post-midnight `setInterval` now cleared on unmount); **useSafeSSEUpdates** process interval 1s → 3s. New docs: STREAMING_SSE.md, SERVERLESS_OPTIMIZATION_AUDIT.md.                                                                                                                                                                                | **Reduce** – fewer timeout “errors”, no timer leak, lower client CPU. If deployed after spike began, would not cause spike.                                                                                                                                                                                                              |
| **v2.49** | Feb 2      | Hydration fixes (DashboardLayout sidebar, useIsMobile), defensive session access on dashboard and sidebar. No new routes or streams.                                                                                                                                                                                                                                                                                                   | **Neutral** – no change to compute.                                                                                                                                                                                                                                                                                                      |
| **v2.50** | Feb 3      | Sidebar state context (persists across nav); Weekly Team Tasks (Not Completed, Delayed, Assign to someone else). Uses existing daily-todos API and SSE.                                                                                                                                                                                                                                                                                | **Neutral** – no new stream endpoints.                                                                                                                                                                                                                                                                                                   |
| **v2.51** | Feb 4      | Build fixes; dashboard Today Todos card aligned with Weekly Team Tasks (same user-stream). No new streams.                                                                                                                                                                                                                                                                                                                             | **Neutral** – no change.                                                                                                                                                                                                                                                                                                                 |
| **v2.52** | Feb 5      | **New stream:** **`GET /api/teams/[id]/stream`** – team page opens EventSource for member updates; visibility refetch when tab becomes visible. Other changes (date dropdown for “Assign to someone else”, client-side safe `response.json()` in several components) do not affect compute.                                                                                                                                            | **Increase** – **11th stream route**; every user on a **team detail** page holds an extra long-lived connection. More concurrent streams when team pages are open.                                                                                                                                                                       |

\* v2.48 changelog lists Jan 25; may have been shipped same day as v2.42 or in a separate deploy.

### Summary of post–v2.42 contributors

- **v2.44 (Jan 28)** is the **strongest candidate** for the spike: dashboard gains **attendance stream** and **daily-todos/user-stream**, so **2 extra streams per dashboard view**. That aligns with the chart (sharp rise around Jan 27–28, peak Jan 29–30).
- **v2.52 (Feb 5)** adds the **teams/[id]/stream**, increasing total stream routes to **11** and adding more connection-hours when users are on team pages.
- **v2.43, v2.45, v2.48** are net **reductions** or **stability** (caching, leak fix, maxDuration). **v2.46, v2.49, v2.50, v2.51** do not add streams or polling (v2.50/v2.51 use the existing **daily-todos** API and **user-stream** SSE introduced in v2.44).

---

## 3. What Drives Vercel Fluid Compute

Fluid compute is consumed by:

1. **Long-running serverless invocations** – e.g. **SSE (stream) routes**. Each open connection holds one function running until timeout (e.g. 60s) or disconnect. You have **11 stream routes** (notifications, activity-logs, deadlines, shoots, daily-todos, attendance, posting-records, pipeline, clients, teams/[id]/stream). More concurrent users or more open tabs/pages = more concurrent streams = more compute hours.
2. **Frequent invocations** – Many GETs (dashboard, clients, teams, notifications, shoots, etc.) and **polling fallbacks** when SSE fails (e.g. 30s interval). Each request is an invocation.
3. **Heavy work per request** – Large Prisma queries or cache misses.

So the spike is most plausibly from: **more SSE connection-hours** and/or **more API calls** (including polling), not from a single “bug” in one component.

---

## 4. How v2.42 and Later Releases Could Have Contributed (Possible Mechanisms)

### 4.1 v2.44 – Dashboard opening 4 streams (very likely)

- As of **v2.44**, every **dashboard** view can open: **clients stream**, **notifications stream**, **attendance stream**, **daily-todos/user-stream**. That is **4 long-running serverless invocations per user on dashboard** (until each hits maxDuration or disconnect).
- Before v2.44: dashboard had 2 streams (clients, notifications); Today’s Todos used **30s polling** (one GET every 30s); attendance calendar did not use the attendance stream for live updates.
- So v2.44 **doubled** the number of concurrent stream connections **on the most common page** (dashboard). This aligns with the spike timing (Jan 28) and is the **single largest change** in the post–v2.42 window that adds connection-hours.

### 4.2 v2.52 – 11th stream on team page

- **v2.52** adds **GET /api/teams/[id]/stream**. Every user viewing a team detail page holds this stream open. More time spent on team pages = more connection-hours from this route.

### 4.3 More traffic to stream-heavy screens (likely)

- **Mobile responsiveness** made the **Social Media Marketing** and **Designing** team screens usable on phones. If more users (or the same users more often) open these screens, each visit can open:
  - **GET /api/deadlines/stream** (deadline calendar on both screens).
- **Designing** screen also passes `additionalTeamIds={[SOCIAL_MEDIA_TEAM_ID]}` so the calendar subscribes to multiple teams; the stream stays one connection but may be used more if that screen is opened more.
- **Conclusion:** Same code, but more usage of stream-heavy pages (especially deadline stream) would increase Fluid compute. Timeline (spike ~2 days after release) fits gradual rollout or weekday vs weekend traffic.

### 4.4 Calendar page – SSE effect and month changes

- Calendar page opens **GET /api/shoots/stream** with a date range derived from **currentMonth**.
- Effect deps: `[session, pathname, currentMonth, processShoots]`. So **every time the user changes month**, the effect re-runs: old stream closes, new stream opens (new date range). This is by design.
- v2.42 did **not** change this effect. It changed **DateCell** keys to include event IDs and assignee IDs. That can cause more DateCell re-mounts when events/assignees change, but does **not** by itself change how often the **calendar page** opens or closes the shoots stream. So this is unlikely to be the main cause of the spike.

### 4.5 Calendar – `dateCellData` useMemo dependency

- v2.42 **removed `events`** from the `dateCellData` useMemo dependency array (lint fix). The chain is: `events` → `eventsByDate` → `getEventsForDate` → `dateCellData`. So when `events` changes, `dateCellData` still updates. No evidence this increases SSE reconnects or fetch frequency.

### 4.6 Reconnection or polling loops (to verify)

- If something caused **SSE to disconnect much more often** (e.g. aggressive re-renders closing the connection, or timeout), clients might reconnect or fall back to **polling** (e.g. 30s). That would increase invocations.
- **Recommendation:** In Vercel, check **function logs** for the busiest routes in the spike window (Jan 27–Feb 2). If you see:
  - Very high **invocation counts** for **stream routes** (e.g. `/api/deadlines/stream`, `/api/shoots/stream`, `/api/notifications/stream`), the driver is more connection-hours or more reconnects.
  - High counts for **REST GETs** (e.g. `/api/shoots`, `/api/notifications`, `/api/deadlines`), polling or repeated fetches are likely.

### 4.7 Notification bell

- v2.42 only added expand/collapse (local state). No new fetch or SSE. Unlikely to contribute.

---

## 5. Root Cause Summary

| Likelihood | Cause                                       | Notes                                                                                                                                                        |
| ---------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **High**   | **Increased usage of stream-heavy screens** | Mobile-friendly SMM/Designing screens → more visits → more open **deadline** (and other) streams → more Fluid compute.                                       |
| **Medium** | **More reconnects or polling**              | If stream timeouts or errors increased (e.g. due to load or platform limits), reconnects and 30s polling fallbacks would add invocations. Check Vercel logs. |
| **Medium** | **Calendar month navigation**               | Each month change opens a new shoots stream. More users or more navigation = more stream churn. Not a bug, but a cost of current design.                     |
| **Low**    | **v2.42 memo/key changes**                  | Calendar DateCell/key and useMemo changes do not obviously increase SSE or fetch rate; no clear loop introduced.                                             |

There is **no single “smoking gun”** in the v2.42 diff that clearly causes a loop or a new stream. The most consistent explanation is **higher usage** of pages that already use long-lived SSE and/or polling, possibly amplified by reconnects or timeouts. The **largest technical change** after v2.42 is **v2.44** (two new dashboard streams); **v2.52** adds the 11th stream for team pages.

---

## 6. What to Fix / How to Fix It

### 6.1 Immediate: Verify in Vercel

1. **Function usage / logs (Jan 25 – Feb 3)**
   - Which routes have the highest **invocation count** and **duration**?
   - Focus on: `/api/*/stream`, `/api/shoots`, `/api/deadlines`, `/api/notifications`, `/api/daily-todos`, `/api/clients`, `/api/teams`, `/api/attendance`.
2. **Errors vs timeouts**
   - For stream routes, distinguish **timeouts** (expected when connections hit `maxDuration`) from real **errors**. High “error” rate on streams is often timeout-related.
3. **Traffic pattern**
   - Compare unique users or page views (if available) before and after Jan 25. If traffic to `/teams/[id]` (SMM/Designing) or `/calendar` went up, that supports “more usage” rather than a regression.

### 6.2 Reduce Fluid compute (no rollback of features)

Apply these in line with [SERVERLESS_OPTIMIZATION_AUDIT.md](./SERVERLESS_OPTIMIZATION_AUDIT.md) and [STREAMING_SSE.md](./STREAMING_SSE.md):

- **Lazy-open SSE**  
  Open each stream only when the **relevant page/tab is visible** (e.g. don’t open pipeline or deadlines stream when user is on dashboard). Close stream on navigate away. Reduces concurrent connection-hours.

- **Increase polling interval when used**  
  Where SSE has a fallback (e.g. 30s), increase to **60s or 120s** and only poll when tab is visible (`document.visibilityState`). Cuts invocation count.

- **Single dashboard payload (optional)**  
  Combine stats + shoots + clients (and optional attendance) into one “dashboard bootstrap” API so one request replaces several. Fewer invocations per load.

- **Stabilize deadline calendar props**  
  In the Designing screen, avoid passing a new array reference every render:  
  `additionalTeamIds={[SOCIAL_MEDIA_TEAM_ID]}`  
  Use a constant or useMemo so the reference is stable and the deadline calendar’s `currentTeamIds` useMemo doesn’t churn. This avoids any theoretical re-run of the SSE effect due to dependency change (even though the string value is stable).

- **Stream duration**  
  Keep `maxDuration = 60` (or higher on Pro) so each stream runs longer and reconnects less often.

- **Lazy-open SSE (other pages)**  
  Open each stream only when the **relevant page/tab is visible** (e.g. don’t open pipeline or deadlines stream when user is on dashboard). Close stream on navigate away.

### 6.3 Optional: Reduce reliance on long-lived SSE

- For **less time-critical** data (e.g. some notifications or activity logs), consider **polling only** (e.g. 60–120s) instead of SSE to avoid long-running functions.
- For **very high scale**, consider an external real-time service (Pusher, Ably, etc.) so Next.js only publishes events and does not hold connections; this reduces serverless connection-hours.

---

## 7. Checklist

- [ ] In Vercel: Identify top 5–10 routes by invocation count and duration for Jan 25 – Feb 3.
- [ ] In Vercel: Check whether stream routes show mostly timeouts vs real errors.
- [ ] Confirm traffic (users/page views) to team screens and calendar around the same period.
- [ ] Implement lazy-open SSE for **dashboard** (e.g. open attendance stream and daily-todos/user-stream only when their sections are visible or after delay), plus at least one other page (e.g. deadlines stream only when on SMM/Designing screen; shoots stream only when on calendar).
- [ ] Increase at least one polling fallback interval (e.g. 30s → 60s) and gate on tab visibility.
- [ ] Stabilize `additionalTeamIds` in Designing screen (constant or useMemo).
- [ ] (Optional) Add a single dashboard bootstrap endpoint and switch dashboard to it.

---

## 8. Conclusion

The Fluid compute spike is **not** primarily caused by v2.42. The **largest technical change** in the relevant window is **v2.44 (Jan 28)**: the dashboard gained **two additional SSE streams** (attendance and daily-todos/user-stream), so **every dashboard view can hold 4 long-running stream connections** instead of 2. That aligns with the spike’s start and peak. **v2.52** adds an 11th stream (teams/[id]/stream) for team detail pages. **v2.42** (mobile + calendar memo) did not add streams; it may have increased traffic to stream-heavy screens. **v2.43, v2.45, v2.48** are net **reductions** (caching, interval leak fix, maxDuration).

**Recommended order:** (1) Verify in Vercel which routes (especially **attendance/stream** and **daily-todos/user-stream**) dominate usage in the spike window. (2) **Lazy-open** attendance and daily-todos/user-stream on the dashboard (e.g. only when section visible or after delay) so dashboard does not open all 4 streams on every load. (3) Apply other lazy-open SSE and polling/visibility tweaks. (4) Optionally consolidate dashboard REST calls and stabilize deadline calendar props. (5) Only consider rolling back a specific release if data ties the spike to that release; the evidence points to **v2.44** as the main contributor, not v2.42.
