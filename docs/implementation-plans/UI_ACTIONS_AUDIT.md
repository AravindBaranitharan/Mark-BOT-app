# UI Actions Audit

This document lists **every button and actionable control** across the app, what each does (user-visible behaviour and underlying function/API), and the **permission or section action** it should map to for access control. Use this as the source of truth to align with `ACTION_PERMISSIONS`, the section catalog, and the Access Management plan.

---

## How to use this audit

- **Screen** = route or main page (e.g. `/dashboard`, `/clients`).
- **Control** = button, submit, link that performs an action, or row/dropdown action.
- **What it does** = user-visible behaviour.
- **Function/API** = underlying call (API route, mutation, navigation).
- **Access** = suggested permission key (from `ACTION_PERMISSIONS`) or section action (from team/section catalog). Gaps vs current RBAC config are noted.

---

## 1. Dashboard (`/dashboard`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Prev** (upcoming shoots) | Previous page of upcoming shoots | Local state `setUpcomingShootsPage` | VIEW_SHOOTS / route |
| **Next** (upcoming shoots) | Next page of upcoming shoots | Local state | VIEW_SHOOTS / route |
| **View all** (shoots) | Navigate to calendar | `router.push("/calendar")` | Route `/calendar` |
| **View all** (clients) | Navigate to clients list | `router.push("/clients")` | Route `/clients` |

*Note: Dashboard also shows role-specific cards (team dashboard, attendance, pending requests). Visibility is role-based; no separate buttons beyond navigation.*

---

## 2. Attendance (`/attendance`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Mark Attendance** | Open dialog to punch in/out or mark status | Opens `MarkAttendanceDialog` | Own attendance (any authenticated with route access) |
| **Request Leave** | Open dialog to submit leave request | Opens `LeaveRequestDialog`; submits to leave API | Own leave (any with route access) |
| **Filters** | Open filter panel for logs | Toggle filter UI | VIEW_LOGS / VIEW_TEAM_LOGS |
| **Clear Filters** | Reset filters | `clearFilters()` | Same as Filters |
| **Approve Leave** | Approve pending leave (as paid leave) | `handleApprove("ABSENT")` → PATCH leave-request approve API | **Gap:** add `APPROVE_LEAVE` [DIRECTOR, PROJECT_MANAGER] |
| **Loss of Pay** | Mark leave as loss of pay | `handleApprove("LEAVE")` → same API | Same as Approve Leave |
| **Reject** | Reject leave request | `handleReject()` → reject API | Same as Approve Leave |
| **Mark Leave** | Switch status to leave (when already approved as absent) | `handleApprove("ABSENT")` | Same as Approve Leave |
| **Cancel** (leave detail) | Close dialog | Close dialog | — |
| Day cell click | Open day detail / leave request detail | Opens sheet or `LeaveRequestDetailDialog` | VIEW_LEAVE_REQUESTS or own |

*Leave request dialog: Submit = POST leave request. Leave request detail dialog: Approve / Loss of Pay / Reject all call PATCH approve/reject APIs.*

---

## 3. Calendar (`/calendar`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Prev** (month) | Previous month | `navigateMonth("prev")` | VIEW_SHOOTS / BOOK_SHOOT |
| **Next** (month) | Next month | `navigateMonth("next")` | Same |
| **Book Shoot** | Open book-shoot dialog (new shoot) | Opens `BookShootDialog` | BOOK_SHOOT / CREATE_SHOOT |
| **Postpone Shoot** | Open book-shoot dialog in postpone mode | Sets `postponedShoot`; same dialog with postpone flow | UPDATE_SHOOT |
| Event click | Open day shoot sheet / details | `handleEventClick` → `DayShootSheet` | VIEW_SHOOTS |
| **Edit** (in sheet/dialog) | Edit shoot details | BookShootDialog in edit mode → PATCH shoot API | UPDATE_SHOOT |
| **Postpone Shoot** (submit in dialog) | Postpone to new date | Postpone API | UPDATE_SHOOT |
| **Book Shoot** (submit in dialog) | Create new shoot | POST shoot API | CREATE_SHOOT / BOOK_SHOOT |
| **Cancel** | Close dialog | Close dialog | — |

*Calendar view also has `onEditEvent` / `onDeleteEvent` (currently console.log); when implemented, map to UPDATE_SHOOT, DELETE_SHOOT.*

---

## 4. Clients list (`/clients`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Add Client** | Open add-client dialog | Opens `AddClientDialog` | CREATE_CLIENT |
| **Edit Client** | Open edit dialog for selected client | `handleEditClient(client.id)` → `EditClientDialog` | UPDATE_CLIENT |
| **Assign Team** | Open assign-team dialog | `handleAssignTeam(client.id)` → AssignTeamDialog | UPDATE_CLIENT / team assignment |
| **Close Client** | Mark client as closed | API (close client) | UPDATE_CLIENT or CLOSE_CLIENT |
| **Reopen Client** | Reopen closed client | API | UPDATE_CLIENT |
| **Remove Client** | Remove client (with confirm) | Delete/remove API + `confirmRemoveClient` | DELETE_CLIENT |
| **Create Account** | Create portal account for client | `handleCreateAccount(client.id)` → API | MANAGE_STAFF_ACCOUNTS or client-account creation |
| **Reset Password** | Reset client user password | API | Same as Create Account |
| **Deactivate Account** | Deactivate client account | API | Same |
| **Clear Filters** (if any) | Reset filters | Local state | VIEW_CLIENTS |

*Row click may navigate to `/clients/[id]`. Inline role check: `canCreateClients = ["DIRECTOR", "PROJECT_MANAGER"]`.*

---

## 5. Client detail (`/clients/[id]`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Back** | Navigate to clients list or referrer | `router.push(backPath)` | Route |
| **Edit Client** | Navigate to edit page | `router.push(\`/clients/${client.id}/edit\`)` | UPDATE_CLIENT |
| **Delete Client** | Delete client with confirm | `handleDeleteClient` → delete API → redirect | DELETE_CLIENT |
| **Prev** / **Next** (month) | Navigate shoot/reel month | `navigateMonth("prev"|"next")` | VIEW_SHOOTS |
| **View** (shoot/reel) | Open shoot drawer or expand | `ClientShootDrawer` / expand | VIEW_SHOOTS |
| Pipeline card actions | Move stage, archive, etc. | Shoot pipeline APIs (see Teams section) | UPDATE_SHOOT, section pipeline |

*Client detail also shows ShootPipelineCards and ClientShootDrawer; stage actions are same as team pipeline.*

---

## 6. Staff (`/staff`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Add Team Member** | Open add-team-member dialog | Opens `AddTeamMemberDialog` | CREATE_STAFF or MANAGE_TEAM_MEMBERS |
| **Edit User** | Open edit user dialog | `setShowEditDialog(true)` → `EditTeamMemberDialog` | UPDATE_STAFF |
| **Create Account** | Create app account for member | `handleCreateAccount(member.id)` → API | MANAGE_STAFF_ACCOUNTS |
| **Reactivate Account** | Reactivate deactivated account | API | MANAGE_STAFF_ACCOUNTS |
| **Reset Password** | Reset password | API | MANAGE_STAFF_ACCOUNTS |
| **Deactivate Account** | Deactivate (with confirm) | `handleDeactivateAccount` | MANAGE_STAFF_ACCOUNTS |
| **Delete Staff** | Delete staff member (with confirm) | `handleDeleteMember` → DELETE API | DELETE_STAFF |
| **Cancel** / **Confirm** (dialogs) | Close or confirm dialog | Local state / submit | — |

---

## 7. Teams (`/teams`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Create Team** | Open create-team dialog | `CreateTeamDialog` | CREATE_TEAM |
| **Edit Order** | Enter reorder mode for team cards | `handleEditModeToggle` → `isEditMode` | UPDATE_TEAM (or specific reorder permission) |
| **Done** | Exit reorder mode | Same toggle | Same |
| **Save Order** | Save team order | `handleSaveOrder` → API | UPDATE_TEAM |
| **Edit** (team card) | Open edit-team dialog | `handleEditTeam(team)` → `EditTeamDialog` | UPDATE_TEAM |
| **Delete** (team card) | Confirm delete team | `handleDeleteTeam(team)` → AlertDialog → `confirmDeleteTeam` | DELETE_TEAM |
| **Delete Team** (confirm) | Confirm delete | DELETE `/api/teams/[id]` | DELETE_TEAM |

*Team card may also have "View" or open team detail → `/teams/[id]`.*

---

## 8. Team detail (`/teams/[id]`) and team screens

Team detail renders a type-specific screen (Content Creation, SMM, Designing). Actions below are from shared and type-specific components.

### 8.1 Shared team components

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Add Member** | Open add-member dialog | `AddMemberDialog` | MANAGE_TEAM_MEMBERS |
| **Edit Team** | Open edit-team dialog | `EditTeamDialog` | UPDATE_TEAM |
| **View details** (date/shoot) | Open date details or shoot drawer | `DateDetailsDialog`, `ClientShootDrawer`, etc. | Section: view |
| **Mark dates** | Open mark-dates sheet | `MarkDatesSheet` | Section: deadlines or shoots |

### 8.2 Shoot pipeline (ShootPipelineCards)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| Stage move (e.g. Not Started → In Progress) | Update shoot stage | PATCH `/api/shoots/[id]/stages` or create stage then PATCH | Section `pipeline`: edit_stage |
| **Archive** | Archive shoot | Archive API / move to archived | Section `pipeline`: archive |
| **Reopen** (archived) | Unarchive | API | Same |

*Guarded by `canPerformActions` (Director, PM, or team manager in code).*

### 8.3 Weekly Todos (TeamWeeklyTodos)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Add Todo** | Add new todo | Create todo API | CREATE_TODO / section weekly_todos |
| **Edit** (todo row) | Edit todo | UPDATE todo API | UPDATE_TODO |
| **Delete** (todo row) | Delete todo (with confirm) | DELETE todo API | DELETE_TODO |

*Component uses `canDeleteTodos`, `canEditTodo` (role + assignee).*

### 8.4 Deadlines / Date details (Social Media & Designing)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Mark In Progress** | Set deadline status to in progress | API | Section deadlines: mark_complete or create/edit |
| **Cancel** / **Delete** | Cancel or delete deadline | API | Section deadlines: delete |
| **In Progress** | Set status in progress | API | Section deadlines (assignee or Director/PM on Designing) |
| **Completed** | Mark deadline complete | API | Section deadlines: mark_complete |
| **Create Deadline** | Create new deadline | API | CREATE_DEADLINE / section deadlines: create |

*SMM screen: only SMM members can edit/mark completed. Designing: assignee or Director/PM can set In progress/Completed.*

### 8.5 Posting (Daily Posting List, SMM / Designing)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Posted** | Mark post as posted (or expand row) | `handlePostedClick` → API or expand | Section posting_schedule: post |
| **Missed** | Mark as missed | API | Section posting_schedule: mark_missed |
| **Plan** | Open plan flow for missed | `handleViewDetails` / assign date | Section posting_schedule: plan |
| **View** / **Hide** | Expand/collapse posted reel info | Toggle row expand | view |
| **Planned Posted** | Mark planned as posted | API | post |

*Access often from `useSocialMediaAccess()` or manager override; should map to section actions post, mark_missed, plan.*

### 8.6 Client inventory (team screens)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Assign** / **Manage clients** | Assign or manage clients for team | `ManageDesignerClientsDialog`, `ManageClientsDialog`, etc. | Section client_inventory: assign |
| **Edit** (client) | Edit client from panel | Edit client API | edit_client |

---

## 9. Pipeline (`/pipeline`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Create Task** / **Add Task** | Open create-task dialog | `CreateTaskDialog` → POST task API | CREATE_TODO or pipeline task create |
| **Delete Task** (kanban card) | Delete task | `onDeleteTask(task)` → DELETE API | DELETE_TODO or pipeline task delete |
| Column drop | Move task (if implemented) | PATCH task status | UPDATE_TODO |

*Pipeline page uses `handleTaskCreated`; kanban receives `onDeleteTask` from page.*

---

## 10. Logs (`/logs`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Filters** | Open filter panel | Toggle filter UI | VIEW_LOGS / VIEW_ALL_LOGS |
| **Clear Filters** | Clear filters | `clearFilters()` | Same |
| **Prev** / **Next** (pagination) | Change page | `handlePageChange` | Same |
| Row / log click | Open log detail dialog | `openLogDialog(log)` | Same |

---

## 11. Settings (`/settings`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Save Changes** (profile) | Update profile | Profile update API | Own profile (or UPDATE_SETTINGS) |
| **Update Password** | Change password | Password API | Own account |
| **Save Preferences** (sidebar) | Save sidebar customization | PATCH sidebar-preferences | **Gap:** VIEW/UPDATE_SIDEBAR_PREFERENCES (who can edit: any auth vs Director) |
| **Save Settings** (other sections) | Save settings | Respective APIs | UPDATE_SETTINGS (Director) |
| **Save Security Settings** | Save security settings | API | UPDATE_SETTINGS |
| **Test Connection** | Test integration (e.g. email) | Test API | UPDATE_SETTINGS |

---

## 12. Invoicing (`/invoicing`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Create Invoice** | Create new invoice (or open form) | Create invoice flow | CREATE_INVOICE |
| **View** / **Edit** (invoice row) | View or edit invoice | Navigate or modal | VIEW_INVOICES, UPDATE_INVOICE |
| **Download** / **Send** (if present) | Download or send invoice | API | VIEW_INVOICES / send |

*Page uses `canCreateInvoices = ["DIRECTOR", "ACCOUNTANT"]`.*

---

## 13. Scripts (`/scripts`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Create New Script** | Create script (or open form) | Create script flow | Route access; no specific action in config (add CREATE_SCRIPT if needed) |
| **View** / **Edit** (row) | View or edit script | Navigate or modal | Same |

---

## 14. Assets (`/assets`)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Upload Assets** | Upload files | Upload API | Route access; no specific action in config (add UPLOAD_ASSETS if needed) |
| **Grid** / **List** view | Toggle view mode | `setViewMode("grid"|"list")` | VIEW (route) |
| **Download** / **View** (asset row) | Download or view asset | API / link | Same |

---

## 15. Auth (user menu, header)

| Control | What it does | Function/API | Access |
|--------|----------------|--------------|--------|
| **Sign In** | Navigate to login | `/auth/login` | Public |
| **Sign Up** | Navigate to register | `/auth/register` | Public |
| **Settings** (user menu) | Navigate to settings | `router.push("/settings")` | VIEW_SETTINGS / route |
| **Log Out** | Sign out | `signOut()` + redirect to login | Any authenticated |

---

## 16. Dialogs (shared) – submit actions

| Dialog | Primary button | What it does | Access |
|--------|----------------|--------------|--------|
| AddClientDialog | **Add Client** | POST create client | CREATE_CLIENT |
| EditClientDialog | **Save** | PATCH client | UPDATE_CLIENT |
| CreateClientAccountDialog | **Create Account** | Create client user account | MANAGE_STAFF_ACCOUNTS or client-account |
| AssignTeamDialog (client) | **Assign** | Assign client to team(s) | UPDATE_CLIENT |
| AddTeamMemberDialog | **Add** | Add member to team | MANAGE_TEAM_MEMBERS |
| EditTeamMemberDialog | **Save** | PATCH team member | UPDATE_STAFF |
| CreateTeamDialog | **Create Team** | POST team | CREATE_TEAM |
| EditTeamDialog | **Save** | PATCH team | UPDATE_TEAM |
| BookShootDialog | **Book Shoot** / **Postpone Shoot** | POST shoot or postpone API | CREATE_SHOOT / UPDATE_SHOOT |
| MarkAttendanceDialog | **Mark Attendance** | POST attendance punch | Own attendance |
| LeaveRequestDialog | **Submit** | POST leave request | Own leave |
| CreateTaskDialog | **Create** | POST pipeline task | CREATE_TODO |

---

## Summary: actions to add to RBAC config (gaps)

| Action key | Suggested roles | Used in |
|------------|-----------------|--------|
| `APPROVE_LEAVE` | DIRECTOR, PROJECT_MANAGER | Attendance leave approval |
| `VIEW_LEAVE_REQUESTS` | DIRECTOR, PROJECT_MANAGER, (own for others) | Leave list / detail |
| `POSTING_POST`, `POSTING_MARK_MISSED`, `POSTING_PLAN` | Section-level (SMM/Designing) or role+team | Daily posting tables |
| `VIEW_SIDEBAR_PREFERENCES`, `UPDATE_SIDEBAR_PREFERENCES` | Any authenticated (own) or restrict | Settings sidebar |
| `CREATE_SCRIPT` | DIRECTOR, PROJECT_MANAGER | Scripts page |
| `UPLOAD_ASSETS` | DIRECTOR, PROJECT_MANAGER | Assets page |
| `VIEW_ACCESS_MANAGEMENT` / `MANAGE_ACCESS` | DIRECTOR | Access Management screen |

Use this audit when defining the **Permission matrix** in Access Management and when implementing **section-level** actions in the team/section catalog.
