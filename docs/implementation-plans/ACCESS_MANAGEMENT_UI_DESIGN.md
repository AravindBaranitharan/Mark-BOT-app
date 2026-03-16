# Access Management – Frontend UI Design

This document describes **how the Access Management screen will look and behave** in the frontend: layout, tabs, tables, permission matrix, “By team” view, and key user flows. It complements the [Access Management Plan](./ACCESS_MANAGEMENT_PLAN.md) and assumes **Option A** (code-defined roles/permissions) for Phase 1, with room to grow toward Option B and team/section editing.

---

## 1. Entry and placement

- **Route:** `/access` — a **standalone** screen, separate from Settings. It is its own top-level page (like Dashboard, Teams, Staff).
- **Who can open it:** Director only (enforced by route guard and API).
- **How users get there:**
  - **Sidebar:** Add an **“Access Management”** item in the main sidebar (same level as Dashboard, Teams, Staff, etc.). It links to `/access` and is **visible only to Director** (filtered via `canAccessRoute(role, '/access')` or a dedicated check so the item is hidden for other roles).
- **Page title:** “Access Management” with short subtitle, e.g. “View and manage roles, permissions, and user access.”

---

## 2. Overall layout

- **Shell:** Reuse existing dashboard layout (sidebar + main content).
- **Main area:** Single page with **tabs** (or horizontal nav) for:
  1. **Roles**
  2. **Permission matrix**
  3. **Users by role**
  4. **By team** (Phase 4)
  5. **Role detail** (optional)
  6. **Audit** (later)

Use your existing tab component (e.g. `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`) so the look matches the rest of the app.

---

## 3. Tab 1 – Roles overview

**Purpose:** See all roles at a glance and jump to details or users.

**Layout:**

- **Heading:** “Roles”
- **Content:** A **card grid** or **table** of roles.

**Per role row/card:**

- **Name** (e.g. Director, Project Manager, Team Manager, Team Member, Accountant, Client, Unassigned).
- **Display name** (if different, from metadata).
- **Short description** (one line from metadata).
- **User count** (e.g. “3 users”).
- **Actions:**
  - “View permissions” → scroll or switch to **Permission matrix** with this role highlighted (or open Role detail).
  - “View users” → switch to **Users by role** with filter set to this role.

**Visual:**

- Simple, scannable list. No create/edit in Phase 1 (Option A).
- Optional: badge or pill for “System role” if you later support custom roles.

---

## 4. Tab 2 – Permission matrix

**Purpose:** See, in one grid, which role has which permission (routes + actions).

**Layout:**

- **Heading:** “Permission matrix”
- **Subheading or tooltip:** “Rows = roles, columns = permissions. ✓ = allowed.”
- **Optional:** “Export” button (CSV or PDF) for audit.

**Table structure:**

- **Rows:** One per role (same order as Roles tab).
- **Columns:**
  - First column: **Role** (name).
  - Next columns: **Permissions**, optionally **grouped**:
    - **Routes** (e.g. `/dashboard`, `/teams`, `/clients`, …).
    - **Actions** (e.g. CREATE_TEAM, UPDATE_CLIENT, VIEW_LOGS, APPROVE_LEAVE, …). Group by area (Teams, Clients, Staff, Shoots, Logs, Settings, Invoicing, etc.) if there are many.
- **Cell content:** Checkmark (✓) or “Yes” if role has that permission; “—” or empty if not. Use muted style for “No” so the grid doesn’t look noisy.

**Behaviour:**

- Read-only in Phase 1.
- If you have many permissions, consider:
  - Collapsible groups (e.g. “Routes”, “Teams”, “Clients”).
  - Horizontal scroll with role column sticky.
- Optional: filter by “Role” or “Permission” (e.g. type to narrow columns).

**Visual:**

- Dense but readable table; reuse existing `Table` components and design tokens.
- Export should produce a file that mirrors this matrix (roles × permissions).

---

## 5. Tab 3 – Users by role

**Purpose:** List users, show their role, and (Phase 2) change a user’s role.

**Layout:**

- **Heading:** “Users by role”
- **Filter:** Dropdown or select “Role” (All, Director, Project Manager, …). Default: “All”.
- **Table columns:**
  - **User** (name + email or avatar + name).
  - **Role** (current role badge or text).
  - **Teams** (optional: list of team names for context).
  - **Actions** (Phase 2): “Change role” dropdown + “Save”.

**Behaviour:**

- **Phase 1:** Table is read-only; filter by role to see “who has which role”.
- **Phase 2:** “Change role” = dropdown with list of roles; on “Save”, call `PATCH /api/access/users/[id]/role` with `{ role }`. Show success/error toast; refresh list or update row.
- Optional: search by name/email.

**Visual:**

- Same table style as elsewhere (e.g. Staff, Clients). Role shown as badge. “Change role” only visible if current user is allowed (Director).

---

## 6. Tab 4 – By team (Phase 4)

**Purpose:** For a selected team, see members and their **section-level permissions** (and optionally edit overrides).

**Layout:**

- **Heading:** “By team”
- **Team selector:** Dropdown or searchable list of teams. Required to see content below.
- **When a team is selected:**

  **Section A – Members**

  - Small table or list: **User**, **Global role**, **Team role** (manager/member). Data from TeamMembership + User.

  **Section B – Section permissions**

  - Subheading: “Section permissions for [Team name]”
  - **Table:** Rows = **sections** (e.g. Client Inventory, Deadlines, Weekly Todos, Logs, Pipeline, Posting Schedule, Designer Cards – depending on team type). Columns = **role context** (e.g. “Team manager”, “Team member”). Cell = list of **allowed actions** (e.g. view, create, edit, mark_complete) or “Default” if no override.
  - **Phase 4 with overrides:** “Edit” per row or “Edit all” → inline checkboxes or multi-select for allowed actions; “Save” → `PUT /api/access/teams/[teamId]/section-permissions`.

**Behaviour:**

- If no team selected, show empty state: “Select a team to view members and section permissions.”
- If team has no overrides, show “Default” and optional tooltip/link explaining default behaviour (from code).

**Visual:**

- Card or panel for “Members” and a separate card/table for “Section permissions”. Use existing form controls (select, checkbox group) for editing.

---

## 7. Tab 5 – Role detail (optional)

**Purpose:** Single place to see everything about one role.

**Layout:**

- **Entry:** From “Roles” tab, “View permissions” (or a “View detail” link) opens this tab with role pre-selected. Or a URL like `/access?tab=role&role=PROJECT_MANAGER`.
- **Content when role is selected:**
  - **Role name** and description.
  - **Route permissions:** List or badges of routes this role can access (from ROUTE_PERMISSIONS).
  - **Action permissions:** List or badges of actions (from ACTION_PERMISSIONS), optionally grouped.
  - **Users with this role:** Same as “Users by role” but filtered to this role (table or list with link to user if you have user detail).

**Visual:**

- Read-only in Phase 1. Simple sections with headings; reuse badge and list components.

---

## 8. Tab 6 – Audit (later)

**Purpose:** Log of who changed what (role assignments, and later permission changes).

**Layout:**

- **Heading:** “Audit log”
- **Table columns:** **Date/time**, **Actor** (who made the change), **Action** (e.g. “Changed role for User X to Project Manager”), **Target** (user or role affected).
- **Filters:** By date range, by actor, by action type.

**Behaviour:**

- Requires backend audit log (e.g. Phase 2 for role changes; Phase 3 for permission edits). Until then, tab can show “Audit log will appear here once changes are made” or be hidden.

---

## 9. Responsive and accessibility

- **Tabs:** On small screens, tabs can wrap or become a dropdown (“Select view: Roles | Matrix | Users | …”).
- **Permission matrix:** Horizontal scroll with sticky first column; ensure focus order and aria-labels so screen readers can navigate.
- **Tables:** Reuse existing responsive table patterns (e.g. card layout on mobile if you use it elsewhere).

---

## 10. Summary: what the user sees

| Tab           | Main content                                      | Actions (Phase 1)     | Actions (Phase 2+)        |
|---------------|---------------------------------------------------|------------------------|----------------------------|
| Roles         | List of roles + user count + links                | View permissions/users | —                          |
| Permission matrix | Grid: roles × permissions (✓ / —)            | Export                 | — (Option B: edit cells)   |
| Users by role | Table of users with role; filter by role          | Filter                 | Change role + Save         |
| By team       | Team selector → members + section permission grid | View only              | Edit section overrides     |
| Role detail   | One role: routes, actions, users                   | —                      | —                          |
| Audit         | Log of changes                                    | —                      | Filter, export             |

This gives a clear, consistent place to **see** “what each role can do” and “who has which role,” and (as you implement phases) to **change** user roles and team/section permissions from the UI.
