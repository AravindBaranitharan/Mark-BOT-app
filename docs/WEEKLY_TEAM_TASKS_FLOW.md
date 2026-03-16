# Weekly Team Tasks – Flow & Permissions

This document describes the **Weekly Team Tasks** section on the **Content Creation** team screen: who can do what, how assignment works, and what actions are available.

**Location:** Content Creation team screen → **“📋 Weekly Team Tasks”** section  
**Component:** `src/components/teams/team-weekly-todos.tsx`  
**Parent:** `src/components/teams/team-type-screens/content-creation/content-creation-team-screen.tsx`

---

## 1. Overview

- **Purpose:** Show and manage **daily tasks** for the team, grouped by **team member** and **day of the week** (Monday–Sunday).
- **Data:** Tasks come from **DailyTodo** (team-scoped, with date, assignee, shoot, deadline type, status).
- **Real-time:** List is kept in sync via **SSE** (`/api/daily-todos/stream?teamId=...`), with polling fallback if SSE fails.
- **Navigation:** User can move **Previous Week** / **Next Week** / **This Week**; current week is Monday-based.

---

## 2. Who Assigns Tasks

**Only these roles can create (assign) new tasks:**

- **TEAM_MANAGER**
- **DIRECTOR**
- **PROJECT_MANAGER**

**Backend:** `POST /api/daily-todos` returns 403 if the user’s role is not in the list above.

**UI:** The **“Assign”** button (per team member card) is shown only when `canAssignTodos` is true (i.e. one of the roles above). **TEAM_MEMBER** does not see “Assign” and cannot create tasks.

---

## 3. Assignment Flow (Create Task)

1. **Trigger:** User with assign permission clicks **“Assign”** on a **team member card** (top-right of that member’s card).
2. **Dialog:** “Assign Task to [Member Name]” opens with:
   - **Select Date** (required) – pick a day in the current week (Mon–Sun).
   - **Related Shoot** (required) – dropdown of `shoots` passed from the content creation screen (team’s shoots).
   - **Topics** (optional) – loaded from reels for the selected shoot (`/api/reels?shootId=...`); optional topic can be appended to the task description.
   - **Deadline Type** (required) – e.g. Topics Planning, Script Writing, Shoot, Editing, Delivery, Custom Task, etc.
   - **Task Title** (required).
   - **Description** (optional).
3. **Summary:** A summary block shows assigned-to, date, shoot, client, shoot date, deadline type, title, topic, description.
4. **Submit:** User clicks **“Assign Task”**.
   - **API:** `POST /api/daily-todos` with `title`, `description`, `date`, `assignedToId`, `teamId`, `shootId`, `deadlineType`.
   - **Editing + topic:** If `deadlineType === "editing"` and description contains `Topic: <topic>`, the API:
     - Finds the reel for that shoot + topic.
     - If that reel already has a `videoEditor`, the todo is **deleted** and the API returns an error: _“This topic already has an editor assigned: …”_.
     - Otherwise it sets the reel’s `videoEditor` to the assigned user’s name.
   - **Notifications:** Assignee gets a notification; activity log and SSE events are published so the list updates in real time.

Assignee does not need to do anything to “accept”; assignment is one-way (manager assigns → assignee sees it and can act on it).

---

## 4. Who Can Do What (Permissions)

| Action                             | TEAM_MEMBER                                                                     | TEAM_MANAGER                                               | DIRECTOR / PROJECT_MANAGER        |
| ---------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------- |
| **View** weekly tasks              | ✅ (own team only)                                                              | ✅                                                         | ✅                                |
| **Assign** (create) task           | ❌                                                                              | ✅                                                         | ✅                                |
| **Edit** task                      | Only **own** tasks (title, description, status; cannot change assignee or date) | All tasks (incl. assignee & date)                          | All tasks (incl. assignee & date) |
| **Delete** task                    | ❌                                                                              | ✅                                                         | ✅                                |
| **Change status** (QC / Completed) | Only on **own** tasks                                                           | Only on **own** tasks (same rule: assignee updates status) | Only on **own** tasks             |

- **Edit:**
  - **TEAM_MEMBER:** Can edit only tasks where `assignedToId === userId`; cannot change `assignedToId` or `date` (API enforces 403).
  - **TEAM_MANAGER / DIRECTOR / PROJECT_MANAGER:** Can edit any task and can change assignee and date.
- **Delete:** Only TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER (API returns 403 for others). In the UI, the delete (X) button is shown only when `canDeleteTodos && canEditTodo(todo)` (so managers/directors/PMs can delete any task they can “edit”).
- **Status (QC / Completed):** Only the **assignee** can move a task to QC or Completed (same for all roles). So a manager can set status only on tasks assigned to them.

---

## 5. User Actions (Summary)

1. **View**
   - See the week (Mon–Sun) and tasks per member per day.
   - Change week: **Previous Week**, **Next Week**, **This Week**.

2. **Assign (create)**
   - **Who:** TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER.
   - **How:** “Assign” on a member card → fill date, shoot, deadline type, title (and optional topic/description) → “Assign Task”.
   - **Result:** New DailyTodo, optional reel `videoEditor` for editing+topic, notification to assignee, activity log, SSE update.

3. **Open task details**
   - **Who:** Anyone who can see the section.
   - **How:** Click a task card.
   - **Result:** “Task Details” dialog (view mode): assigned to, date, shoot, client, deadline type, title, description, status. If the user can edit that task, an **Edit** button is shown.

4. **Edit task**
   - **Who:** Assignee only for TEAM_MEMBER; any manager/director/PM for all tasks.
   - **How:** In Task Details → **Edit** → change title, description, (if manager/director/PM) assignee and date, and status → **Save Changes**.
   - **API:** `PATCH /api/daily-todos/[id]`; backend enforces role and “own task” rules.

5. **Status: QC / Completed / Not Completed**
   - **Who:** Only the **assignee** of the task (any role).
   - **How:** On the task card (or in details dialog): **QC**, **Completed**, or **Not Completed** → confirm in alert dialog.
   - **API:** `PATCH /api/daily-todos/[id]` with `{ status: "qc" }`, `{ status: "completed" }`, or `{ status: "not_completed" }`. When the user clicks **Completed**, if the task’s due date is **before today**, the app sends `status: "delayed"` instead of `"completed"`.
   - **Result:** Status badge and icon update; activity log and notifications if someone else changed it; SSE update. For **Not Completed**, managers/directors/PMs can then reassign the task via Edit.

6. **Delete task**
   - **Who:** TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER only.
   - **How:** X on task card (when permitted) → confirm in alert dialog.
   - **API:** `DELETE /api/daily-todos/[id]`. If task was “editing” with a topic, the related reel’s `videoEditor` is cleared.
   - **Result:** Task removed from list, assignee notified, activity log, SSE update.

---

## 6. Task Statuses

- **pending** – Not started (default).
- **in_progress** – In progress.
- **qc** – In QC (assignee can set via “QC” button).
- **completed** – Done (assignee can set via “Completed” button; only if due date is today or in the past is treated as “on time”).
- **delayed** – Completed after the due date. When the assignee clicks “Completed” and the task’s due date is **before today**, the status is set to **Delayed** instead of Completed.
- **not_completed** – Assignee marked the task as not completed. Team Managers, Directors, and Project Managers can then **reassign** the task to another person via **Edit** (change “Assigned To” and optionally the date).

Status can also be changed in the **Edit** form (all options, including Delayed and Not Completed) for users who have edit permission.

---

## 7. Data & APIs

| Endpoint                                 | Purpose                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| `GET /api/daily-todos?teamId=...`        | Initial/fetch list (optional `date` filter). TEAM_MEMBER must be in that team. |
| `GET /api/daily-todos/stream?teamId=...` | SSE: initial payload + live create/update/delete for the team.                 |
| `POST /api/daily-todos`                  | Create task (TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER only).                    |
| `PATCH /api/daily-todos/[id]`            | Update task (assignee/date/status rules as above).                             |
| `DELETE /api/daily-todos/[id]`           | Delete task (TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER only).                    |
| `GET /api/reels?shootId=...`             | Used when assigning: load topics for the selected shoot.                       |

---

## 8. Integration with Content Creation Screen

- **Props to `TeamWeeklyTodos`:** `teamId`, `teamMembers` (from `team?.members`), `shoots` (from `allShootsForDeadlines`).
- **Team members:** Same list as the rest of the content creation screen (used for assignee dropdown and per-member columns).
- **Shoots:** Used for “Related Shoot” in the assign dialog and for displaying shoot/client on task cards and in details.
- **Real-time:** No extra wiring; the section subscribes to `/api/daily-todos/stream?teamId=...` and updates the list on create/update/delete.

---

## 9. Summary Table

| Question                                    | Answer                                                                                                                                                           |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Who assigns?**                            | TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER (via “Assign” on a member card).                                                                                         |
| **Who can edit?**                           | Assignee only for TEAM_MEMBER; managers/directors/PMs can edit any task (including assignee and date).                                                           |
| **Who can delete?**                         | TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER only.                                                                                                                    |
| **Who can set QC/Completed/Not Completed?** | Only the **assignee** of that task (any role). **Completed** after due date becomes **Delayed**. **Not Completed** tasks can be reassigned by managers via Edit. |
| **How is assignment done?**                 | Assign dialog for new tasks. Reassign existing (e.g. Not Completed) tasks via Edit → change Assigned To.                                                         |
| **Special rule (editing + topic)?**         | For “editing” + topic in description, one editor per reel topic; API rejects if that topic already has an editor and clears reel editor on delete.               |

This is the full flow and permission model for the Weekly Team Tasks section on the content creation screen.
