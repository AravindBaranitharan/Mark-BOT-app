# Phase 4: SSE & Real-Time Consistency

**Goal:** Use SSE payloads for incremental updates where possible; remove redundant manual refresh triggers.

**Depends on:** None. Can run in parallel with other phases.

**Related:** [IMPROVEMENT_ROADMAP.md §4](../IMPROVEMENT_ROADMAP.md), [COMPREHENSIVE_APP_AUDIT.md](../COMPREHENSIVE_APP_AUDIT.md)

---

## Verified references (current codebase)

| Doc / claim                                     | Status                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dashboard clients SSE does full fetch on update | ❌ **Outdated.** Dashboard **already** applies incremental updates in `src/app/dashboard/page.tsx` (lines 302–346): on `data.type === "update"` it merges `updatedClient` into state; full `fetchClients()` only as fallback when update data is incomplete. COMPREHENSIVE_APP_AUDIT §1.2 should be updated. |
| Posting records: manual refresh triggers        | ✅ Still relevant – components use SSE but may still have refreshTrigger / manual refetch on every change.                                                                                                                                                                                                   |
| Calendar: polling when dialog open              | ✅ COMPREHENSIVE_APP_AUDIT §1.3 – verify in calendar/page.tsx if still true.                                                                                                                                                                                                                                 |

---

## 4.1 Use SSE payloads instead of full refetch

- [x] **Audit remaining SSE consumers**
  - Dashboard clients: already incremental. Attendance calendar card, deadlines, logs, pipeline, team weekly todos: already merge. Fixed: Attendance page (main) and Calendar page (shoots) were doing full refetch on update; now merge.

- [x] **Apply incremental merge where missing**
  - Attendance page: on `data.type === "update"`, merge `data.attendance` into `todayAttendances` by id. Calendar page: on update with `data.shoot`, merge into `shoots` via `safeUpdate({ shoots: merged })`; full fetch only when payload incomplete.

**Acceptance:** No component that receives an “update” event with full entity data performs a full list refetch when a merge is possible.

---

## 4.2 Remove redundant manual refresh triggers

- [x] **Posting records**
  - Remove or reduce `refreshTrigger`-based refetches that fire on every small change. Rely on SSE (and optional polling fallback when SSE fails). Keep one explicit “Refresh” button or refetch only on reconnect/error.
  - Ref: COMPREHENSIVE_APP_AUDIT §1.1.

- [x] **Other components**
  - Search for `refreshTrigger`, `fetchClients()`, `fetchShoots()`, etc. called from event handlers or after local mutations. Prefer updating state from SSE or optimistic update; remove duplicate refetch where it’s redundant.

**Acceptance:** Posting-related screens don’t do a full refetch on every status update; at most one refetch on reconnect or user “Refresh”.

---

## 4.3 Calendar polling (optional)

- [x] **Check calendar page**
  - Verified: Calendar uses SSE only; no polling when dialog is open. `useSafeSSEUpdates` queues updates during interactions. COMPREHENSIVE_APP_AUDIT §1.3 updated accordingly.

**Acceptance:** Calendar either uses SSE only or documents why polling when dialog is open is required.

---

## Phase 4 completion checklist

- [x] All SSE “update” handlers that receive full entity data use merge, not full refetch.
- [x] Posting record components no longer refetch on every small change; SSE (or fallback) is the source of truth.
- [x] COMPREHENSIVE_APP_AUDIT §1.2 updated to note dashboard clients already use incremental updates.
