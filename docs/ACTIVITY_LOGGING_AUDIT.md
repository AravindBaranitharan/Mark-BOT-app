# Activity Logging – Full Audit & Implementation Plan

This document audits **activity log** creation across the codebase: where logs are created, how clear they are, where they are missing, and how change history is stored. **No code changes are made in this document**; it is the reference before implementing improvements.

**Related:** [COMPREHENSIVE_APP_AUDIT.md](./COMPREHENSIVE_APP_AUDIT.md) (activity logging gaps), [IMPROVEMENT_ROADMAP.md](./IMPROVEMENT_ROADMAP.md).

---

## 1. Current activity log system

### 1.1 Data model (`prisma/schema.prisma`)

- **ActivityLog:** `id`, `action`, `entityType`, `entityId`, `description`, `metadata` (JSON), `userId`, `teamId`, `createdAt`.
- **metadata** can contain: `oldValues`, `newValues`, `changes` (from/to per field), plus arbitrary keys (e.g. `shootId`, `clientId`).

### 1.2 How logs are created

1. **Server-side (API routes)**  
   Call `createActivityLog()` from `@/lib/utils/activity-logger`. The helper:
   - Accepts `oldValues`, `newValues` and builds `metadata.changes` (from/to per changed field).
   - Stores `metadata.oldValues`, `metadata.newValues`, and `metadata.changes`.
   - Publishes to Redis for SSE and invalidates cache.

2. **Client-side (UI)**  
   `POST /api/activity-logs` with body: `action`, `entityType`, `entityId`, `description`, `metadata`, `teamId`.  
   **Important:** The create-log schema does **not** accept `oldValues` or `newValues` as top-level fields. So when the client sends them (e.g. from `past-shoots-drawer`), they are **stripped** and never persisted. Change history from client-originated logs is lost unless the client embeds old/new inside `metadata`.

### 1.3 Where logs are displayed

- **Global logs:** `src/app/logs/page.tsx` – filter by team, entity type, user, date range; detail dialog shows description, action, entity, user, team, and **metadata.changes** / **metadata.oldValues** / **metadata.newValues**.
- **Team logs:** `src/app/teams/[id]/logs/page.tsx` – same API filtered by `teamId`.
- **Entity type filter** on logs page: `shoot`, `deadline`, `reel`, `todo`, `topic`, `team` only. Other entity types (e.g. `client`, `staff`, `client_posting_record`, `designer_assignment`, `social_media_assignment`, `leave_request`, `attendance`) are not in the dropdown but still appear in the list.

---

## 2. API routes that create activity logs (current)

| API route                                                 | Action(s)                                            | Entity type             | Description quality                                  | oldValues/newValues                                      |
| --------------------------------------------------------- | ---------------------------------------------------- | ----------------------- | ---------------------------------------------------- | -------------------------------------------------------- |
| **Teams**                                                 |                                                      |                         |                                                      |                                                          |
| POST /api/teams                                           | created                                              | team                    | Created team name                                    | newValues                                                |
| PUT /api/teams/[id]                                       | updated                                              | team                    | "Updated team \"{name}\""                            | old/new                                                  |
| DELETE /api/teams/[id]                                    | deleted                                              | team                    | "Deleted team \"{name}\""                            | oldValues                                                |
| POST /api/teams/[id]/members                              | member_added                                         | team                    | Added "{name}" as {role}                             | newValues                                                |
| PUT /api/teams/[id]/members/[memberId]                    | member_role_updated                                  | team                    | Updated "{name}" role from X to Y                    | oldValues                                                |
| DELETE /api/teams/[id]/members/[memberId]                 | member_removed                                       | team                    | Removed "{name}"                                     | metadata only                                            |
| POST /api/teams/[id]/members/[memberId]/reassign          | (reassign)                                           | team                    | (needs verification)                                 |                                                          |
| PATCH /api/teams/reorder                                  | (reorder)                                            | team                    | (needs verification)                                 |                                                          |
| POST /api/teams/[id]/clients                              | (add client to team)                                 | (needs verification)    |                                                      |                                                          |
| DELETE /api/teams/[id]/clients/[clientId]                 | (remove client)                                      | (needs verification)    |                                                      |                                                          |
| **Clients**                                               |                                                      |                         |                                                      |                                                          |
| POST /api/clients                                         | created                                              | client                  | Created client "{name}" (company)                    | newValues                                                |
| PUT /api/clients/[id]                                     | updated                                              | client                  | "Updated client \"{name}\""                          | old/new (name, email, company, phone, address)           |
| DELETE /api/clients/[id]                                  | deleted                                              | client                  | Deleted client "{name}"                              | oldValues                                                |
| POST /api/clients/[id]/close                              | closed                                               | client                  | Closed client "{name}"                               | old/new                                                  |
| POST /api/clients/[id]/reopen                             | reopened                                             | client                  | Reopened client "{name}"                             | old/new                                                  |
| POST /api/clients/[id]/assign-team                        | team_assigned                                        | client                  | Assigned client to team "{name}"                     | old/new teamId                                           |
| POST /api/clients/[id]/posting-records/assign-date        | posting_date_assigned                                | client_posting_record   | Assigned posting date …                              | metadata only                                            |
| POST /api/clients/[id]/posting-schedule                   | posting_schedule_created                             | client_posting_schedule | Created posting schedule                             | metadata only                                            |
| **Shoots**                                                |                                                      |                         |                                                      |                                                          |
| POST /api/shoots                                          | created                                              | shoot                   | (needs verification)                                 |                                                          |
| PATCH /api/shoots/[id]                                    | updated                                              | shoot                   | "Updated shoot \"{title}\""                          | old/new (title, date, status, etc.)                      |
| DELETE /api/shoots/[id]                                   | deleted                                              | shoot                   | (needs verification)                                 |                                                          |
| PATCH /api/shoots/[id]/status                             | status_changed                                       | shoot                   | Changed shoot status from X to Y                     | old/new status                                           |
| POST /api/shoots/[id]/postpone                            | (postpone)                                           | shoot                   | (needs verification)                                 |                                                          |
| PATCH /api/shoots/[id]/stages/[stageId]                   | (stage update)                                       | shoot_stage             | (needs verification)                                 |                                                          |
| POST /api/shoots/[id]/stages                              | (create stage)                                       | (none)                  | **No log**                                           |                                                          |
| **Reels**                                                 |                                                      |                         |                                                      |                                                          |
| POST /api/reels                                           | created                                              | reel                    | Topic "{topic}" created for shoot "{title}"          | newValues                                                |
| PUT /api/reels                                            | updated                                              | reel                    | Writer set / Topic updated (contextual)              | old/new (topics, status, editor, writer)                 |
| DELETE /api/reels                                         | deleted                                              | reel                    | Topic "{topic}" deleted from shoot                   | oldValues                                                |
| **Daily todos**                                           |                                                      |                         |                                                      |                                                          |
| POST /api/daily-todos                                     | created                                              | todo                    | (needs verification)                                 |                                                          |
| PATCH /api/daily-todos/[id]                               | status_changed / updated                             | todo                    | Status/reassign/updated with date and assignee names | old/new (title, description, status, assignedToId, date) |
| DELETE /api/daily-todos/[id]                              | deleted                                              | todo                    | Deleted task "{title}"                               | oldValues                                                |
| **Deadlines**                                             |                                                      |                         |                                                      |                                                          |
| POST /api/deadlines                                       | created                                              | deadline                | Created deadline "{title}" for team (shoot)          | metadata                                                 |
| PATCH /api/deadlines/[id]                                 | updated                                              | deadline                | Updated deadline "{title}"                           | old/new                                                  |
| DELETE /api/deadlines/[id]                                | deleted                                              | deadline                | Deleted deadline "{title}"                           | oldValues                                                |
| **Topics**                                                |                                                      |                         |                                                      |                                                          |
| POST /api/topics                                          | created                                              | topic                   | (needs verification)                                 |                                                          |
| PUT /api/topics/[id]                                      | updated                                              | topic                   | (needs verification)                                 |                                                          |
| DELETE /api/topics/[id]                                   | deleted                                              | topic                   | (needs verification)                                 |                                                          |
| **Staff**                                                 |                                                      |                         |                                                      |                                                          |
| POST /api/staff                                           | created                                              | staff                   | (needs verification)                                 |                                                          |
| PUT /api/staff/[id]                                       | updated                                              | staff                   | (needs verification)                                 |                                                          |
| DELETE /api/staff/[id]                                    | deleted                                              | staff                   | (needs verification)                                 |                                                          |
| PATCH /api/staff/[id]/close                               | (close account)                                      | staff                   | (needs verification)                                 |                                                          |
| POST /api/staff/[id]/reactivate                           | (reactivate)                                         | staff                   | (needs verification)                                 |                                                          |
| POST /api/staff/[id]/deactivate                           | (deactivate)                                         | staff                   | (needs verification)                                 |                                                          |
| POST /api/staff/[id]/create-account                       | (create account)                                     | staff                   | (needs verification)                                 |                                                          |
| POST /api/staff/[id]/reset-password                       | (reset password)                                     | staff                   | (needs verification)                                 |                                                          |
| **Designer / Social media assignments**                   |                                                      |                         |                                                      |                                                          |
| POST /api/designers/[id]/clients                          | client_assigned / client_reassigned                  | designer_assignment     | Assigned/Transferred client "{name}" to designer     | metadata                                                 |
| DELETE /api/designers/[id]/clients/[clientId]             | client_unassigned                                    | designer_assignment     | Removed client from designer                         | metadata                                                 |
| POST /api/social-media/managers/[id]/clients              | client_assigned / client_reassigned                  | social_media_assignment | Same pattern                                         | metadata                                                 |
| DELETE /api/social-media/managers/[id]/clients/[clientId] | client_unassigned                                    | social_media_assignment | Same pattern                                         | metadata                                                 |
| **Posting records**                                       |                                                      |                         |                                                      |                                                          |
| POST /api/posting-records/[id]/status                     | posting_record_planned, posting_record_updated, etc. | client_posting_record   | Contextual (planned, posted, missed, etc.)           | metadata                                                 |
| **Client accounts**                                       |                                                      |                         |                                                      |                                                          |
| POST /api/client-accounts                                 | created                                              | (needs verification)    |                                                      |                                                          |
| **Tasks (pipeline)**                                      |                                                      |                         |                                                      |                                                          |
| POST /api/tasks                                           | created                                              | task                    | (needs verification)                                 |                                                          |
| PATCH /api/tasks/[id]                                     | updated                                              | task                    | (needs verification)                                 |                                                          |
| DELETE /api/tasks/[id]                                    | deleted                                              | task                    | (needs verification)                                 |                                                          |
| **Mobile**                                                | Mirrors daily-todos and tasks with logs              | todo / task             | Same as web                                          |                                                          |

---

## 3. API routes that mutate data but do NOT create activity logs

| API route                                | What it does                                             | Recommended action                                                                                                                    |
| ---------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Attendance**                           |                                                          |                                                                                                                                       |
| POST /api/attendance                     | Mark check-in, check-out, status (present, absent, etc.) | Add log: entityType e.g. `attendance`, action e.g. `marked` / `updated`, description with date and status, optional old/new status.   |
| PATCH /api/attendance/[id]               | Update single attendance record                          | Add log with old/new values (e.g. status, check-in time).                                                                             |
| **Leave requests**                       |                                                          |                                                                                                                                       |
| POST /api/leave-requests                 | Create leave request                                     | Add log: entityType `leave_request`, action `created`, description with dates and type.                                               |
| PATCH /api/leave-requests/[id]/approve   | Approve/reject leave                                     | Add log: action `approved` / `rejected`, description with approver and outcome; store old/new status in metadata.                     |
| DELETE /api/leave-requests/[id]          | Cancel leave request                                     | Add log: action `cancelled` or `deleted`.                                                                                             |
| **Shoots – create stage**                |                                                          |                                                                                                                                       |
| POST /api/shoots/[id]/stages             | Create shoot stage                                       | Add log: entityType e.g. `shoot_stage`, action `created`, description with stage name and shoot title.                                |
| **Notifications**                        |                                                          |                                                                                                                                       |
| PATCH /api/notifications/[id]/read       | Mark read                                                | Optional: log `notification_read` (low priority).                                                                                     |
| PATCH /api/notifications/read-all        | Mark all read                                            | Optional (low priority).                                                                                                              |
| DELETE /api/notifications/[id]           | Delete notification                                      | Optional (low priority).                                                                                                              |
| **Posting records – generate month**     |                                                          |                                                                                                                                       |
| POST /api/posting-records/generate-month | Generate month of records                                | Add log: entityType `client_posting_schedule` or `posting_records`, action e.g. `month_generated`, description with client and month. |
| **Auth / user (optional)**               |                                                          |                                                                                                                                       |
| POST /api/auth/change-password           | User changes password                                    | Optional: log `password_changed` (sensitive – consider audit-only, no teamId).                                                        |
| POST /api/auth/register                  | New user registration                                    | Optional: log `user_registered`.                                                                                                      |
| **Other**                                |                                                          |                                                                                                                                       |
| PUT /api/user/sidebar-preferences        | Save sidebar order/hidden items                          | Usually not logged (UI preference).                                                                                                   |
| POST /api/calendar                       | (calendar action – verify)                               | Add log if it mutates data.                                                                                                           |
| POST /api/team-types                     | Create team type                                         | Add log if business-relevant.                                                                                                         |

---

## 4. Client-originated activity logs

### 4.1 Past-shoots drawer (reel inventory)

- **File:** `src/components/teams/past-shoots-drawer.tsx`
- **When:** User edits reels (topic, status, editor, writer, etc.) and clicks Save; or deletes a reel row.
- **Flow:**
  - Reel updates: `PUT /api/reels` (server already logs per reel with old/new).
  - Reel deletes: `DELETE /api/reels` (server already logs per reel).
  - **Additionally** the client builds `updateLogEntries` via `buildUpdateLogEntries()` and sends each to `POST /api/activity-logs` with `action`, `entityType`, `entityId`, `description`, `metadata`, `oldValues`, `newValues`, `teamId`.
- **Problem:** `POST /api/activity-logs` schema does not accept `oldValues` or `newValues`. They are dropped on parse. So:
  - Client creates **duplicate** log entries for the same reel updates (once from PUT /api/reels, once from POST /api/activity-logs).
  - The client-originated entries **do not** get change history (old/new) stored, because the server never persists them.
- **Recommendation:**
  1. Either **stop** sending client-side log entries for reel updates/deletes that are already logged by PUT/DELETE /api/reels (avoid duplicates and rely on server old/new).
  2. Or, if client-specific wording is desired, **extend** `POST /api/activity-logs` to accept optional `oldValues` and `newValues` and merge them into `metadata` (same as `createActivityLog()`), then persist `metadata` including `changes` derived from them.

### 4.2 Reel row delete in drawer

- Delete sends one `POST /api/activity-logs` with action `deleted`, entityType `reel`, description, metadata, oldValues, teamId.
- Same issue: `oldValues` are not in the schema and are lost. Server-side `DELETE /api/reels` already logs each deletion with oldValues; so either rely on that or fix POST to accept and store oldValues/newValues.

---

## 5. Description and clarity issues

### 5.1 Descriptions that are clear

- Team: member added/removed/role updated with names and role.
- Client: created, closed, reopened, team assigned, deleted with client name.
- Shoot: status change “from X to Y”; shoot updated with title.
- Reel: topic created/updated/deleted with topic and shoot title; writer set.
- Daily todo: status changed / reassigned / updated with task title, date, and assignee names; deleted with title.
- Deadline: created/updated/deleted with title and team (and shoot if any).
- Posting records: planned, marked posted, etc. with client and dates.
- Designer/social: client assigned/unassigned/reassigned with names.

### 5.2 Descriptions that could be clearer

- **Generic “Updated …”**  
  Some routes use only “Updated client \"{name}\"" or “Updated shoot \"{title}\"" without saying **what** changed. The **change history** is in `metadata.changes` (or oldValues/newValues), so the UI can show it, but the one-line description could optionally include a short summary (e.g. “Updated client \"X\" (email, phone)” when those fields changed).
- **Entity types not in filter**  
  Logs page filter has: shoot, deadline, reel, todo, topic, team. Missing: client, staff, todo (already there), client_posting_record, designer_assignment, social_media_assignment, leave_request, attendance, shoot_stage, task, etc. Adding these to the filter (or an “Other” bucket) would make it easier to find logs by category.
- **Action labels**  
  Actions are technical (e.g. `member_role_updated`, `posting_record_planned`). Consider a small mapping in the UI to display friendlier labels (e.g. “Role updated”, “Post planned”) while keeping the raw action in the API.

---

## 6. Change history (oldValues / newValues / metadata.changes)

### 6.1 Where it works (server-side only)

- **createActivityLog()** in `activity-logger.ts` correctly:
  - Writes `oldValues` and `newValues` into `metadata`.
  - Builds `metadata.changes` (from/to per key) when both old and new are provided.
- All API routes that call `createActivityLog()` with `oldValues` and `newValues` therefore get full change history in the log.

### 6.2 Where it is lost

- **POST /api/activity-logs** (client-originated):
  - Schema: `action`, `entityType`, `entityId`, `description`, `metadata`, `teamId` only.
  - Body fields `oldValues` and `newValues` are **not** in the schema and are **dropped**.
  - So any client sending oldValues/newValues (e.g. past-shoots-drawer) does not get them stored. The logs UI expects `metadata.changes` or `metadata.oldValues`/`metadata.newValues` for the “Change Summary” and “New Values”/“Old Values” sections; for these client-created logs, those sections will be empty.

### 6.3 Log detail UI

- **Logs page** (`src/app/logs/page.tsx`): Detail dialog shows `metadata.fieldsChanged`, `metadata.changes` (from/to), and falls back to `metadata.oldValues` / `metadata.newValues`. So for server-created logs with old/new, the history is visible. For client-created logs without persisted old/new, it is not.

---

## 7. Summary: what to do before any code changes

### 7.1 Gaps to fix (in order of impact)

1. **Add activity logs to mutation routes that have none**
   - **Attendance:** POST (mark attendance), PATCH (update record).
   - **Leave requests:** POST (create), PATCH approve, DELETE (cancel).
   - **Shoot stages:** POST (create stage).
   - **Posting records:** POST generate-month (if it mutates data).
     Use clear descriptions (who, what, when/date, old status → new status where relevant) and include oldValues/newValues for updates.

2. **Fix client-originated change history**
   - Option A: Extend `POST /api/activity-logs` schema to accept optional `oldValues` and `newValues`; in the handler, merge them into `metadata` and compute `metadata.changes` (same logic as `createActivityLog()`), then save.
   - Option B: Stop sending duplicate reel logs from past-shoots-drawer and rely on PUT/DELETE /api/reels logs (which already have old/new). Option A is better if you want client-custom descriptions or other client-only context.

3. **Keep existing logs and history**
   - No migration needed for existing rows. Going forward:
     - Ensure every **update** or **status change** passes `oldValues` and `newValues` where possible so `metadata.changes` is populated.
     - For **create** and **delete**, keep storing at least `newValues` or `oldValues` (and entity identifiers in metadata) so the log remains interpretable later.

4. **Clarity and discoverability**
   - Optionally improve one-line descriptions for “Updated X” to mention what changed (e.g. “Updated client \"X\" (email, phone)” when only those fields change).
   - Add missing entity types to the logs page filter (client, staff, attendance, leave_request, client_posting_record, designer_assignment, social_media_assignment, shoot_stage, task, etc.) or group as “Other”.
   - Optionally add a mapping from internal action strings to user-friendly labels in the logs UI.

### 7.2 Checklist before implementing

- [ ] Decide: persist client-sent oldValues/newValues via POST /api/activity-logs (Option A) or remove duplicate client log calls for reels (Option B).
- [ ] List exact mutation endpoints to add logging (attendance, leave-requests, shoots/[id]/stages POST, posting-records/generate-month, etc.).
- [ ] For each new log: choose action, entityType, description format, and which old/new fields to include.
- [ ] Add new entity types to logs page filter (and optional action label map) so new logs are discoverable and clear.

---

## 8. File reference

| Area                          | File(s)                                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------------------------- |
| Activity log helper           | `src/lib/utils/activity-logger.ts`                                                                  |
| Activity log API (GET + POST) | `src/app/api/activity-logs/route.ts`                                                                |
| Activity log stream           | `src/app/api/activity-logs/stream/route.ts`                                                         |
| Logs UI (global)              | `src/app/logs/page.tsx`                                                                             |
| Logs UI (team)                | `src/app/teams/[id]/logs/page.tsx`                                                                  |
| Client-originated reel logs   | `src/components/teams/past-shoots-drawer.tsx` (buildUpdateLogEntries, save handler, delete handler) |
| Cache invalidation            | `src/lib/cache/activity-logs.ts`                                                                    |
| Prisma model                  | `prisma/schema.prisma` (ActivityLog)                                                                |

This document is the single reference for “what is logged, where, and what’s missing” before making any code changes to activity logging.
