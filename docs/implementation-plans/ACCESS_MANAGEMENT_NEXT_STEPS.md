# Access Management – Next Steps (Build UI First, Then Implement Roles)

This document is the **recommended implementation order**: build the Access Management screen UI first (so you have one place to see and, later, manage access), then **properly implement roles** across the app so every route and button is driven by the same RBAC config.

**Why this order:**  
- The UI gives you a visible “source of truth” and makes it obvious if a permission is missing or wrong.  
- Implementing roles after the UI ensures you’re gating the right actions (from [UI_ACTIONS_AUDIT.md](./UI_ACTIONS_AUDIT.md)) and keeps the matrix and real behaviour in sync.

---

## Part A: Build the Access Management Screen UI

Goal: A working, Director-only **standalone** screen at `/access` (Access Management — not part of Settings) that shows roles, the permission matrix, and users by role. No schema change; data comes from existing `ROUTE_PERMISSIONS`, `ACTION_PERMISSIONS`, and `User.role`.

### A.1 Metadata for roles and permissions

- Add a **metadata** layer (in code or a static file, e.g. `src/lib/rbac/metadata.ts` or `metadata.json`):
  - **Roles:** `displayName`, optional `description` for each `UserRole` (Director, Project Manager, Team Manager, Team Member, Accountant, Client, Unassigned).
  - **Permissions:** For each route and action, a `displayName` and optional `group` (e.g. “Teams”, “Clients”, “Logs”, “Routes”) so the matrix can show readable labels and grouped columns.
- No DB change; this is only for the UI.

### A.2 Read-only APIs

Implement under a **Director-only** guard (session check):

| Endpoint | Returns |
|----------|---------|
| `GET /api/access/roles` | List of roles (enum values + display name, description, user count). |
| `GET /api/access/permissions` | List of permissions: routes and actions, with display names and groups (from metadata + `ROUTE_PERMISSIONS`, `ACTION_PERMISSIONS`). |
| `GET /api/access/matrix` | Role × permission matrix (computed from config). |
| `GET /api/access/users` | Users with `id`, `name`, `email`, `role`; optional `teams`. Filter query by `role`. Use existing user/staff list or a thin wrapper. |

All of these **read** from `src/lib/rbac/config.ts` and the new metadata; no writes.

### A.3 Access Management page (UI)

- **Route:** `/access` — standalone Access Management screen (separate from Settings).
- **Guard:** Redirect or 403 if `session.user.role !== 'DIRECTOR'`.
- **Layout:** Same dashboard layout; main content = **tabs** (see [ACCESS_MANAGEMENT_UI_DESIGN.md](./ACCESS_MANAGEMENT_UI_DESIGN.md)):
  1. **Roles** – Cards or table: role name, description, user count; “View permissions” → switch to Matrix (or highlight role); “View users” → switch to Users tab with role filter.
  2. **Permission matrix** – Table: rows = roles, columns = permissions (grouped: Routes, then action groups). Cell = ✓ or —. Optional: Export (CSV).
  3. **Users by role** – Table: user (name, email), role, optional teams. Filter dropdown by role. Read-only for now (Phase 2 will add “Change role”).
- **Data:** Roles tab and Matrix use `GET /api/access/roles` and `GET /api/access/matrix`; Users tab uses `GET /api/access/users` with optional `?role=...`.
- **Entry point:** In the **sidebar**, add an “Access Management” tab (same level as Dashboard, Teams, Staff, etc.) that links to `/access`. The item is **visible only to Director** (e.g. `canAccessRoute(role, '/access')` or `canPerformAction(role, 'VIEW_ACCESS_MANAGEMENT')` so the sidebar hides it for other roles). The screen is standalone — not part of the Settings page.

### A.4 Add Access Management to RBAC config

- In `src/lib/rbac/config.ts`:
  - Add route for the page to `ROUTE_PERMISSIONS` for DIRECTOR only: `/access`.
  - Add optional actions: `VIEW_ACCESS_MANAGEMENT` and, later, `MANAGE_ACCESS` (both DIRECTOR only), so they appear in the matrix and can be reused for the guard.

**Checkpoint:** Director can open Access Management from the sidebar and see Roles, Permission matrix, and Users by role, all read-only and driven by current config.

---

## Part B: Implement Roles Properly Across the App

Goal: Every route and every actionable button is gated by the same RBAC config; no ad-hoc `allowedRoles` or hardcoded role checks. Use [UI_ACTIONS_AUDIT.md](./UI_ACTIONS_AUDIT.md) as the list of “what to gate.”

### B.1 Close config gaps

In `src/lib/rbac/config.ts`, add the **action gaps** identified in the audit and in the main plan (Appendix A.2):

| Action | Roles |
|--------|--------|
| `APPROVE_LEAVE` | DIRECTOR, PROJECT_MANAGER |
| `VIEW_LEAVE_REQUESTS` | DIRECTOR, PROJECT_MANAGER (and “own” for others – can stay in API logic) |
| `CREATE_SCRIPT` | DIRECTOR, PROJECT_MANAGER |
| `UPLOAD_ASSETS` | DIRECTOR, PROJECT_MANAGER |
| `VIEW_SIDEBAR_PREFERENCES`, `UPDATE_SIDEBAR_PREFERENCES` | e.g. all authenticated for “own” (or restrict if you prefer) |
| `VIEW_ACCESS_MANAGEMENT` | DIRECTOR |

Posting actions (`POSTING_POST`, `POSTING_MARK_MISSED`, `POSTING_PLAN`) can stay as **section-level** for now (team/section catalog in Phase 4); document them in the section catalog and gate in components by existing `useSocialMediaAccess()` or team role until you add the section access service.

### B.2 Centralize route and action checks

- **Routes:** Ensure middleware or layout uses `canAccessRoute(session.user.role, pathname)` for all dashboard routes; redirect or 403 if not allowed. Sidebar already uses this to hide links; ensure direct URL access is also blocked.
- **Actions:** Introduce a small helper or hook used everywhere:
  - e.g. `canPerformAction(session.user.role, 'CREATE_CLIENT')` for buttons,
  - or `useCan('CREATE_CLIENT')` that returns a boolean from session + config.
- **Optional:** Add `getRolesForRoute(pathname)` and “who can do action X” to metadata/API so the Access Management UI can show them without duplicating logic.

### B.3 Enforce in APIs

- For each API that performs a sensitive action (create/update/delete client, team, staff, shoot, leave approval, invoice, etc.):
  - Resolve the user’s role from the session (or from a server-side `getServerSession`).
  - Call `canPerformAction(role, 'ACTION_KEY')` (and, where needed, team/resource checks).
  - Return 403 if not allowed.
- Use the same action keys as in `ACTION_PERMISSIONS` and the UI audit (e.g. `APPROVE_LEAVE` for leave approval, `CREATE_CLIENT` for creating a client).

### B.4 Gate UI by permission

- Go screen-by-screen (or component-by-component) from [UI_ACTIONS_AUDIT.md](./UI_ACTIONS_AUDIT.md):
  - For each **button or action**, add a check: only render (or disable) the button if `canPerformAction(role, correspondingAction)` (and any team/resource condition).
  - Prefer one place per screen: e.g. `const canCreateClients = canPerformAction(role, 'CREATE_CLIENT')` then use `canCreateClients` for “Add Client” and any other create-client actions on that page.
- Remove or replace **inline** `allowedRoles` arrays and hardcoded `userRole === 'DIRECTOR'` with the shared helper so the single source of truth is `config.ts` (and later, the Access Management matrix).

### B.5 Document context rules

- In a short doc or section (e.g. in the main plan or in-code comments), list **context-based** rules that are not just “role X”: e.g. “Approve leave: DIRECTOR or PROJECT_MANAGER”; “Team pipeline actions: same role as CREATE_SHOOT plus must be in team or Director/PM.” This keeps the matrix and real behaviour aligned and makes the “By team” / section work later easier.

**Checkpoint:** All routes and actions in the audit are either allowed or denied by the same RBAC config; the Access Management matrix accurately reflects what users can do.

---

## Part C: Optional follow-ups (after B)

- **Phase 2 (Edit user role):** Add `PATCH /api/access/users/[id]/role`, Director-only. In Access Management → Users by role, add “Change role” dropdown and Save. Optional: simple audit log (who changed whose role when).
- **Phase 3 (DB-driven):** If you later want to edit permissions without code deploy, follow the main plan’s Option B (Permission/Role/RolePermission tables, RBAC service, editable matrix).
- **Phase 4 (Team/section):** Section catalog, TeamSectionPermission, “By team” tab, and `canDoInTeamSection()`; then gradually replace inline team/section checks with that service.

---

## Suggested order of work (summary)

| Step | What | Outcome |
|------|------|--------|
| 1 | Metadata (roles + permissions display names, groups) | UI can show readable labels |
| 2 | GET /api/access/roles, permissions, matrix, users (Director-only) | Backend ready for the screen |
| 3 | Page at /access + guard + tabs (Roles, Matrix, Users) | Access Management screen live |
| 4 | Link from Settings (Director only) + VIEW_ACCESS_MANAGEMENT in config | Directors can discover and open the screen |
| 5 | Add gap actions to ACTION_PERMISSIONS | Matrix and enforcement complete in config |
| 6 | Enforce canAccessRoute in middleware/layout for dashboard routes | Direct URL access respects roles |
| 7 | Enforce canPerformAction in APIs for all sensitive actions | Backend fully respects RBAC |
| 8 | Gate every button/action in the app using canPerformAction (from UI audit) | UI and matrix in sync; single source of truth |

After step 8, you have the Access Management UI built and roles properly implemented; Phase 2 (change role) and Phase 4 (by team) can follow when you’re ready.
