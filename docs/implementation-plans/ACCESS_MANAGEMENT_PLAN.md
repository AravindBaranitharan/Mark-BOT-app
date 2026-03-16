# Access Management Plan

This document outlines how to introduce a **proper Access Management** experience for your custom ERP: a dedicated screen to see and control who can access what, and a path from the current “four roles that grew complex” setup to a maintainable, auditable system.

---

## 1. Current state (where you are)

### 1.1 Roles

- **Prisma enum `UserRole`:** `UNASSIGNED`, `DIRECTOR`, `PROJECT_MANAGER`, `TEAM_MANAGER`, `TEAM_MEMBER`, `CLIENT`, `ACCOUNTANT`.
- **User model:** Each user has a single `role: UserRole`.
- There is **no UI** to view or edit “what each role can do”; changes require code edits.

### 1.2 Where access is defined

- **`src/lib/rbac/config.ts`**
  - **ROUTE_PERMISSIONS:** role → list of route prefixes (e.g. which pages each role can open).
  - **ACTION_PERMISSIONS:** action key → list of roles (e.g. who can CREATE_TEAM, VIEW_LOGS, etc.).
- **API routes and components:** Many places do **inline** checks, e.g. `allowedRoles: [DIRECTOR, PROJECT_MANAGER, TEAM_MANAGER]`, and **team membership** (e.g. “user is in this team”) or **resource ownership** (e.g. “user is assignee of this deadline”). Those rules are **not** centralized in the RBAC config.

### 1.3 Pain points

- No single place to **see** “what does Role X have access to?”
- Adding a new permission or role means editing code and redeploying.
- Hard to **audit** “who can do what” and to **onboard** new people (no self-service view).
- Mix of **role-based** and **context-based** (team, resource) rules with no clear documentation or UI.

---

## 2. Goals for Access Management

1. **Visibility:** One place (Access Management screen) to see roles, what they can access (routes + actions), and which users have which roles.
2. **Control (over time):** Ability to change what a role can do and who has that role, without code changes where possible.
3. **Audit:** Clear picture of “who can see/do what” for compliance and support.
4. **Scalability:** Structure that supports more roles and finer-grained permissions later without a full rewrite.

---

## 3. Concepts (roles vs permissions)

- **Role:** A label assigned to users (e.g. “Project Manager”, “Team Member”). It groups a set of allowed **routes** and **actions**.
- **Permission:** A single “capability,” e.g. “access /dashboard” or “create team” or “view all logs.” In your app today this is expressed as:
  - **Route permission:** “can access path X” (from ROUTE_PERMISSIONS).
  - **Action permission:** “can do action Y” (from ACTION_PERMISSIONS).
- **User–role assignment:** “User U has role R.” Today this is the single `User.role` field.
- **Context-based rules:** “User can do X **only when** they are in team T or owner of resource R.” These stay in code/API logic but should be **documented** and, later, optionally driven by config.

For the **first version** of Access Management, the focus is **visibility and documentation** of the existing model (roles + route/action permissions), plus a clear path to **editing** and **user–role assignment** in the UI.

---

## 4. Option A vs Option B (high level)

|                              | Option A: Keep code-defined roles & permissions                                                         | Option B: DB-driven roles & permissions                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Roles**                    | Stay as enum + config (ROUTE_PERMISSIONS, ACTION_PERMISSIONS)                                           | New `Role` table; permissions in DB (e.g. `Permission`, `RolePermission`)                    |
| **User assignment**          | Keep `User.role` (single role); UI only **displays** and maybe **edits** this field                     | Keep `User.role` for now, or add `UserRoleAssignment` (user ↔ role) for multiple roles later |
| **Access Management screen** | Read-only (or edit only `User.role`) + **permission matrix** and **role summary** generated from config | Full CRUD: create/edit roles, attach/detach permissions, assign users to roles               |
| **Pros**                     | No schema change; fast to ship; single source of truth remains code                                     | Flexible; add/rename roles and permissions without deploy; better for many roles/permissions |
| **Cons**                     | Adding a new permission still requires code + deploy                                                    | More work: migrations, APIs, UI, and migrating existing checks to read from DB               |

**Recommendation:** Start with **Option A** to get the **Access Management screen** and **audit visibility** quickly; design the UI and naming so that a future move to **Option B** (DB-driven) is a natural evolution (e.g. same “role” and “permission” concepts, same matrix view).

---

## 5. Access Management screen (what to build)

Regardless of A or B, the screen should answer:

- What **roles** exist?
- What can each role **do** (routes + actions)?
- **Which users** have which role(s)?
- (Later) Who **changed** what and when (audit log).

### 5.1 Suggested tabs or sections

1. **Roles overview**
   - List of roles (from enum today, or from DB later).
   - For each role: short description, number of users, and “View permissions” / “View users.”

2. **Permission matrix (Role × Permission)**
   - Rows: roles (or role groups).
   - Columns: permissions (grouped e.g. by “Routes” and “Actions,” or by area like “Teams,” “Clients,” “Logs”).
   - Cell: “Yes” / “No” (and later “Edit” if Option B).
   - Export (CSV/PDF) for audit.

3. **Users by role**
   - List users; show each user’s role.
   - Filter by role.
   - If you allow editing in Phase 1: “Change role” (dropdown) and save (updates `User.role`).

4. **Role detail (optional)**
   - One page per role: name, description, list of route permissions, list of action permissions, list of users with that role.

5. **Audit (later phase)**
   - Log of “User X assigned Role Y to User Z” / “User X changed permissions for Role R” (when you have edit capability and, in Option B, DB-backed permissions).

### 5.2 Who can access the Access Management screen?

- Restrict to a small set of roles, e.g. **DIRECTOR** only (or DIRECTOR + a future “Access Admin” role).
- Enforce in:
  - **Route guard / middleware:** e.g. `/access` only if `session.user.role === 'DIRECTOR'`.
  - **API:** Any API that returns roles/permissions or updates user role must check the same.

---

## 6. Data model (Option A – no schema change)

- **Roles:** Continue to use Prisma `UserRole` enum.
- **Route permissions:** Continue to use `ROUTE_PERMISSIONS` in `rbac/config.ts`.
- **Action permissions:** Continue to use `ACTION_PERMISSIONS` in `rbac/config.ts`.
- **User–role:** Keep `User.role` on `User`; the Access Management UI only **reads** (and optionally **updates**) this field via existing or new APIs.

You can add a small **metadata** layer in code (or a static JSON file) to make the UI nicer, e.g.:

- Role display names and descriptions.
- Permission display names and grouping (e.g. “Teams” → CREATE_TEAM, UPDATE_TEAM, …).

No new tables; no migration.

---

## 7. Data model (Option B – DB-driven, for later)

If you later move to DB-driven access:

- **Permission**
  - `id`, `key` (e.g. `route:/dashboard`, `action:CREATE_TEAM`), `category` (e.g. `route` | `action`), `displayName`, `description`, optional `resource` (e.g. `team`, `client`).
- **Role**
  - `id`, `name` (e.g. `PROJECT_MANAGER`), `displayName`, `description`, `isSystem` (so you don’t delete built-ins).
- **RolePermission**
  - `roleId`, `permissionId` (many-to-many).
- **User**
  - Keep `role` for backward compatibility, **or** remove it and rely only on:
- **UserRoleAssignment**
  - `userId`, `roleId`, `assignedById`, `assignedAt` (optional: validFrom/validTo for time-bound access).

Then:

- **ROUTE_PERMISSIONS / ACTION_PERMISSIONS** become **queries** (e.g. “all permission keys for role R” or “all roles that have permission P”).
- Access checks in APIs/components call a small **RBAC service** that loads from DB (with caching).

Migration path: seed `Permission` and `Role` from current enum + config; backfill `RolePermission` from ACTION_PERMISSIONS and ROUTE_PERMISSIONS; set `User.role` from existing data; then switch checks to the new service and optionally add UserRoleAssignment.

---

## 8. Backend (APIs)

### 8.1 Option A (read-only or minimal write)

- **GET /api/access/roles**
  - Returns list of roles (enum values + optional display name/description from config or static JSON).
- **GET /api/access/permissions**
  - Returns list of permissions: route permissions (from ROUTE_PERMISSIONS) and action permissions (from ACTION_PERMISSIONS), optionally grouped.
- **GET /api/access/matrix**
  - Returns role × permission matrix (computed from ROUTE_PERMISSIONS and ACTION_PERMISSIONS).
- **GET /api/access/users**
  - Returns users with their current role (and maybe team memberships for context), filterable by role. Use existing user/staff APIs if they already expose role; otherwise a thin wrapper.
- **PATCH /api/access/users/[id]/role** (optional in Phase 1)
  - Body: `{ "role": "PROJECT_MANAGER" }`. Updates `User.role`. Only allowed for DIRECTOR (or future access admin).

All of these should require the caller to be allowed to “manage access” (e.g. DIRECTOR only).

### 8.2 Option B (when you move to DB)

- CRUD for **roles** and **permissions** (if you allow creating new ones).
- **RolePermission:** add/remove permission to/from role.
- **User role:** update via UserRoleAssignment or `User.role` depending on your model.
- Same “matrix” and “users by role” endpoints, but backed by DB queries.

---

## 9. Frontend (Access Management screen)

- **Route:** `/access` — a **standalone** Access Management screen (not part of the Settings page). Reachable via a dedicated **“Access Management”** item in the sidebar (visible only to directors).
- **Layout:** Tabs or sections: **Roles**, **Permission matrix**, **Users by role**, (optional) **Role detail**, (later) **Audit**.
- **Permission matrix:** Table or grid; rows = roles, columns = permissions (or grouped). Use existing design system (e.g. table component, badges). Optional: export button.
- **Users by role:** Table of users with role column; filter by role; optional “Change role” dropdown and save (calls PATCH above).
- **Role detail:** If you add it, show role name, description, and two lists: “Route permissions” and “Action permissions,” plus “Users with this role.”

Keep **no** role/permission creation in Phase 1 if you stay on Option A; the matrix and user list are derived from config and `User.role`.

---

## 10. Context-based rules (team, resource ownership)

Today, many checks are not only “role X” but “role X **and** (user in team T **or** user is assignee of resource R). Those stay in **code** for now. To make Access Management complete:

1. **Document** them in one place (e.g. a markdown doc or a “Context rules” section in this plan): list features and the exact condition (role + team/resource).
2. **In the UI,** you can show a short note per area, e.g. “Team-scoped: in addition to role, user must be a member of the team.”
3. **Later,** if you need to configure “which roles can do X in team context,” you can introduce scoped permissions (e.g. “UPDATE_DEADLINE_IN_TEAM”) or resource-based policies (Option B extension).

This keeps the first version simple while making the full picture visible and documentable.

---

## 11. Team-scoped access and section-level customisation

You have **multiple teams**; members of each team should **only** see and access **that team’s screens**. Within each team screen there are **sections** (e.g. Client Inventory, Pipeline, Deadlines, Weekly Todos, Logs, Posting Schedule), and you want to **customise** which actions (view, create, edit, approve, etc.) are allowed **per team** and **per section**. This section plans how to model and configure that.

### 11.1 What “team-scoped” means today

- **Route:** `/teams/[teamId]` — user should only be able to open this for **teams they belong to** (except DIRECTOR/PROJECT_MANAGER who often see all teams).
- **Data:** Team membership is already in **TeamMembership** (`userId`, `teamId`, `role`: `"manager"` | `"member"`). So “which teams can this user see?” = teams where they have a row in TeamMembership (plus global roles that bypass this).
- **Current behaviour:** Sidebar filters teams by membership for TEAM_MANAGER/TEAM_MEMBER; APIs often filter by `teamId` and/or membership. There is no **single configurable rule**; logic is spread across components and APIs.

**Goal:** Make “user can only access their team screens” explicit and, where needed, **configurable** (e.g. per-team visibility or per-team-role overrides).

### 11.2 What “section-level customisation” means

Within a team screen (e.g. Content Creation, SMM, or Designing), there are **sections**:

| Team type / screen   | Example sections                                                                 |
|----------------------|-----------------------------------------------------------------------------------|
| Content Creation     | Client Inventory, Shoots/Calendar, Deadlines, Weekly Todos, Logs, Pipeline       |
| Social Media (SMM)    | Client Inventory, Deadline Calendar, Daily Posting, My Deadlines, Logs            |
| Designing             | Designer Cards, Client Inventory, Deadline Calendar, My Deadlines, Daily Posting  |

For each **section**, you may want to control:

- **Who can see it** (view).
- **Who can create / edit / delete** (e.g. deadlines, todos, posting records).
- **Who can perform special actions** (e.g. approve leave, mark deadline complete, assign clients).

Today this is hardcoded: e.g. `canPerformActions = isDirectorOrPM || userRole === TEAM_MANAGER || team.members.some(...)`. You want to **customise** this so that, for example:

- **Team 1 – Deadlines section:** Manager can create/edit/complete; Member can only view and mark own complete.
- **Team 2 – Deadlines section:** Manager can do everything; Member can create and edit (different from Team 1).
- **Team 1 – Client Inventory:** Only Manager can assign clients; Members view only.

So the model needs: **(team, section, role-in-context) → allowed actions**. “Role-in-context” can be either the **global** `User.role` (DIRECTOR, TEAM_MANAGER, TEAM_MEMBER, …) or the **team-level** role (`TeamMembership.role`: manager vs member), or both.

### 11.3 Concepts for team and section access

- **Team visibility:** User can “see” a team (e.g. in sidebar, and can open `/teams/[teamId]`) if they have a **TeamMembership** for that team, **or** if their global role is DIRECTOR/PROJECT_MANAGER (and you allow “see all teams”). No extra table needed for “which teams can user see” if you keep membership as the source of truth; optional: **TeamAccessRule** if you need “user U can see team T even without membership” (e.g. observers).
- **Section:** A fixed list of section keys per **team type** (e.g. `content_creation`, `social_media`, `designing`). Each key maps to a known area of the UI (e.g. `client_inventory`, `deadlines`, `weekly_todos`, `logs`, `pipeline`, `posting_schedule`, `designer_cards`). Sections can be shared across team types (e.g. `deadlines` exists in all three).
- **Section action:** For each section, define a small set of **actions** (e.g. `view`, `create`, `edit`, `delete`, `assign`, `approve`, `mark_complete`). Not every section has every action; you define a list per section.
- **Who gets to do what:** Either by **global role** (User.role) or by **team role** (TeamMembership.role: manager vs member), or a combination. For customisation you need a way to say: “In **Team T**, in **Section S**, for **role R** (global or team), allow **actions** [view, edit].” That’s a **TeamSectionPermission** (or “team section policy”).

### 11.4 Data model for section-level customisation (DB)

To **customise** per team and per section without code changes, store overrides in the DB.

**Option 1 – Override table (minimal)**

- **TeamSectionPermission** (or `TeamSectionPolicy`)
  - `teamId`, `sectionKey` (e.g. `deadlines`, `client_inventory`), `roleContext` (e.g. `global:TEAM_MEMBER` or `team:member`), `allowedActions` (e.g. `["view","mark_complete"]`).
  - Interpretation: “In this team, for this section, for this role context, only these actions are allowed.” If there is **no** row, fall back to **default** behaviour (current hardcoded logic or a default matrix in config).
  - Optional: `denyActions` if you prefer “allow by default, deny explicitly.”

**Option 2 – Default matrix + overrides**

- **SectionDefinition** (can be code or DB): list of `sectionKey`, `teamType`, `displayName`, `possibleActions` (e.g. `[view, create, edit, delete, mark_complete]`).
- **DefaultSectionPermission** (code or DB): for each (sectionKey, globalRole or teamRole), default `allowedActions`. Example: “For section `deadlines`, global role TEAM_MEMBER, default = [view, mark_complete].”
- **TeamSectionPermission** (DB): same as Option 1; only **overrides** per team. Resolution: “effective permissions for (team, section, user) = DefaultSectionPermission(section, user’s role) merged/overridden by TeamSectionPermission(team, section, user’s role).”

**Recommendation:** Start with **Option 1** and a **default** in code (current behaviour). When no row exists for (teamId, sectionKey, roleContext), use existing logic (e.g. canPerformActions, canEditDeadline). When a row exists, it **replaces** the default for that team/section/role (whitelist: only listed actions are allowed).

**Role context:** Store either:

- **Global role only:** `roleContext = User.role` (e.g. `TEAM_MANAGER`, `TEAM_MEMBER`). Simple; matches current “role + team membership” checks.
- **Team role only:** `roleContext = TeamMembership.role` (e.g. `manager`, `member`). Lets you say “in this team, all managers do X, all members do Y” regardless of global role.
- **Both:** e.g. `roleContext = "global:TEAM_MEMBER,team:manager"` so you can refine “TEAM_MEMBER who is manager of this team” vs “TEAM_MEMBER who is member.” More flexible, more complex.

For a first version, **team role** (manager vs member) is often enough and aligns with “members of each team” and “customised actions per section”: e.g. “In Team 1, section Deadlines, **team manager** can [view, create, edit, mark_complete]; **team member** can [view, mark_complete].”

### 11.5 Resolving “can user U do action A in team T, section S?”

1. **Can user see team T?** If not (no membership and not DIRECTOR/PM), deny everything for that team.
2. **Get user’s role context** for team T: e.g. global `User.role` and/or `TeamMembership.role` for (userId, teamId).
3. **Load effective permissions** for (teamId, sectionKey, roleContext):  
   - If **TeamSectionPermission** exists: use `allowedActions` from that row.  
   - Else: use **default** from code (current behaviour) or DefaultSectionPermission.
4. **Check:** Is `A` in the allowed actions for that section? If yes, allow; else deny.

APIs and components then call a small **access service** (e.g. `canDoInTeamSection(userId, teamId, sectionKey, action)`) instead of inline role checks. You can keep backward compatibility by making the service return “use default” when no override exists and calling existing helpers in that case.

### 11.6 Defining sections and actions (catalog)

Create a **catalog** (in code or DB) so the UI and backend share the same keys:

**Sections (examples)** — key, team type(s), display name, possible actions:

| sectionKey        | teamTypes              | displayName       | possibleActions                    |
|-------------------|------------------------|-------------------|------------------------------------|
| client_inventory  | content_creation, smm, designing | Client Inventory  | view, assign, edit_client          |
| deadlines         | content_creation, smm, designing | Deadlines         | view, create, edit, delete, mark_complete, assign |
| weekly_todos      | content_creation       | Weekly Todos       | view, create, edit, delete, assign |
| logs              | content_creation, smm, designing | Logs              | view                              |
| pipeline          | content_creation       | Pipeline           | view, edit_stage, archive          |
| posting_schedule  | smm, designing         | Posting Schedule   | view, post, mark_missed, plan      |
| designer_cards    | designing              | Designer Cards     | view, assign                       |

You can add more sections and actions as you need. The Access Management UI will list sections per team type and let admins set allowed actions per (team, section, role).

### 11.7 Access Management UI for team and section access

Add to the Access Management screen:

1. **“By team” view**
   - Dropdown or list of teams. When a team is selected:
     - Show **members** (from TeamMembership) and their **team role** (manager/member) and **global role**.
     - Show **section permissions** for this team: table or cards where each row is a section and each column is a role context (e.g. “Team manager”, “Team member”), with checkboxes or multi-select for **allowed actions**.
   - If no override exists for (team, section, role), show “Default” and a link to the default matrix; when overridden, show the overrides and allow edit/save.

2. **“Section defaults” (optional)**
   - A matrix: sections × (global role or team role) → default actions. Used when TeamSectionPermission has no row. Can be read-only at first (from code) or editable if you store defaults in DB.

3. **“By user” view (extension of Users by role)**
   - When viewing a user, show **teams they belong to** and, for each team, a short summary: “In Team A: Manager → can edit deadlines, view logs; In Team B: Member → view only deadlines.” This can be computed from TeamSectionPermission + defaults.

4. **APIs**
   - **GET /api/access/teams/[teamId]/section-permissions** — list overrides for this team (and optionally effective permissions with defaults merged).
   - **PUT /api/access/teams/[teamId]/section-permissions** — save overrides for this team (body: array of { sectionKey, roleContext, allowedActions }). Only DIRECTOR (or access admin).
   - **GET /api/access/sections** — return section catalog (sectionKey, teamTypes, displayName, possibleActions) for building the UI.

### 11.8 Migration and rollout

- **Schema:** Add **TeamSectionPermission** (and optionally SectionDefinition / DefaultSectionPermission if you want them in DB). Backfill: no rows initially → everything uses current (default) behaviour.
- **Resolution:** Implement `canDoInTeamSection(userId, teamId, sectionKey, action)` that: (1) loads TeamSectionPermission for (teamId, sectionKey, user’s role context); (2) if found, checks action in allowedActions; (3) if not found, falls back to current logic (canPerformActions, canEditDeadline, etc.).
- **Replace checks gradually:** In team screens and APIs, replace inline `canPerformActions` / `canEditDeadline` with a call to the new service where it makes sense. Prefer one place per section (e.g. a hook `useTeamSectionAccess(teamId, sectionKey)` that returns `{ canView, canCreate, canEdit, canDelete, ... }`).
- **UI:** Add “By team” and section-permission editing in Access Management; only show for DIRECTOR. Document “Default” behaviour in the UI so admins know what applies when they don’t override.

### 11.9 Summary (team and section)

- **Team-scoped route access:** User sees only teams they’re in (TeamMembership) or all teams if DIRECTOR/PM; keep this explicit and document it; optional future: TeamAccessRule for exceptions.
- **Section-level customisation:** Introduce a **section catalog** (sections + possible actions) and **TeamSectionPermission** (per-team, per-section, per-role-context allowed actions). Resolve with a small access service; fall back to current behaviour when no override exists.
- **Access Management UI:** “By team” view (members + section permissions matrix), optional “Section defaults,” extended “By user” view with team/section summary; APIs to read/write section overrides and section catalog.
- **Role context:** Prefer **team role** (manager vs member) for section permissions so “members of each team” and “customised actions per section” are configurable per team without touching code.

---

## 12. Implementation phases

### Phase 1 – Visibility (Option A, read-only)

- Add **metadata** (display names, grouping) for roles and permissions in code (or static JSON).
- Implement **GET /api/access/roles**, **GET /api/access/permissions**, **GET /api/access/matrix**, **GET /api/access/users** (or reuse existing user list with role).
- Build **Access Management** page: Roles overview, Permission matrix, Users by role. Restrict route to DIRECTOR (or chosen admin role).
- **Document** context-based rules (team/resource) in a short section or doc.

**Outcome:** One place to see “what each role can do” and “who has which role.”

### Phase 2 – Edit user role (still Option A)

- Add **PATCH /api/access/users/[id]/role** with auth check (DIRECTOR only).
- In Access Management, add “Change role” for each user and save.
- Optional: simple **audit log** (e.g. “User X changed User Y’s role to Z at time T”) in a table or activity log.

**Outcome:** Directors can change a user’s role from the UI without DB schema change.

### Phase 3 – Optional: DB-driven (Option B)

- Design and add **Permission**, **Role**, **RolePermission** (and optionally **UserRoleAssignment**).
- Seed from current enum and config; migrate existing `User.role` and backfill.
- Implement RBAC **service** that resolves “can user U do X?” from DB (with caching).
- Replace direct use of `ROUTE_PERMISSIONS` / `ACTION_PERMISSIONS` and inline role checks with service calls where appropriate.
- Extend Access Management UI: edit role permissions (matrix), create/customize roles if desired.
- Add **audit** for permission and role assignment changes.

**Outcome:** Flexible, editable access control without code deploy for permission changes.

### Phase 4 – Team-scoped and section-level access

- Define **section catalog** (sections + possible actions) per team type; expose via **GET /api/access/sections**.
- Add **TeamSectionPermission** table (teamId, sectionKey, roleContext, allowedActions); migration and backfill (empty = use defaults).
- Implement **access service** that resolves `canDoInTeamSection(userId, teamId, sectionKey, action)` with fallback to current logic when no override exists.
- Add **GET/PUT /api/access/teams/[teamId]/section-permissions** (DIRECTOR only).
- In Access Management UI: add **“By team”** view (select team → members + section-permission matrix); allow editing and saving overrides.
- Optionally: **“By user”** view extended with “teams and section access” summary.
- Gradually replace inline `canPerformActions` / section-specific checks with the new service (or a hook like `useTeamSectionAccess(teamId, sectionKey)`).

**Outcome:** Directors can customise, per team and per section, what team managers vs team members (or global roles) can do, without code changes. Team members only see and access their own teams’ screens; section actions are configurable per team.

---

## 13. Checklist (summary)

- [ ] Decide: Option A first (recommended) vs jump to Option B.
- [ ] Add metadata for roles/permissions (display names, groups) if needed for UI.
- [ ] Implement read-only APIs: roles, permissions, matrix, users by role.
- [ ] Build Access Management screen (roles, matrix, users); restrict to DIRECTOR.
- [ ] Document context-based rules (team/resource) in one place.
- [ ] (Phase 2) Add PATCH user role API and “Change role” in UI; optional audit log.
- [ ] (Phase 3, optional) DB model for roles/permissions; RBAC service; editable matrix and audit.
- [ ] (Phase 4) Section catalog; TeamSectionPermission model and APIs; “By team” view and section-permission editing; access service and gradual replacement of inline section checks.

This plan gives you a clear path from “four roles that became complex” to a proper Access Management screen, optional DB-driven permissions, and **team-scoped access** with **section-level customisation** so that members of each team only see their team screens and actions per section can be configured per team.

---

## Appendix A: Full route and screen audit

This appendix ensures **every section and screen** in the app is accounted for in the access plan. Use it to verify coverage and to find gaps (routes or actions used in code but not in RBAC config).

### A.1 All app routes (from codebase)

| Route | Description | In ROUTE_PERMISSIONS? | Team-scoped? | Notes |
|-------|-------------|------------------------|--------------|--------|
| `/` | Root/landing | No (redirect or dashboard) | No | Typically redirects; not in config. |
| `/dashboard` | Dashboard | Yes (all except CLIENT/UNASSIGNED) | No | Cards/sections may be role-specific. |
| `/attendance` | Attendance page | Yes | No | Leave approve = Director/PM only (inline). |
| `/calendar` | Calendar (shoots) | Yes | No | Shoot actions gated by role + team. |
| `/logs` | Global logs | Yes | No | VIEW_LOGS, VIEW_ALL_LOGS, VIEW_TEAM_LOGS in config. |
| `/teams` | Teams list | Yes | No | Team list filtered by membership for TM/Member. |
| `/teams/[id]` | Team detail (type-specific screen) | Yes (via `/teams`) | **Yes** | User must be member or Director/PM. Section permissions per §11. |
| `/teams/[id]/logs` | Team logs page | Yes (via `/teams`) | **Yes** | Same as team detail. |
| `/teams/[id]/pipeline/archived` | Archived pipeline | Yes (via `/teams`) | **Yes** | Same as team detail. |
| `/staff` | Staff list/management | Yes (Director, PM) | No | VIEW_STAFF, CREATE/UPDATE/DELETE_STAFF in config. |
| `/pipeline` | Pipeline (tasks) | Yes | No | User's own tasks; task actions in config. |
| `/clients` | Clients list | Yes | No | VIEW_CLIENTS, etc. Clients list can be team-filtered. |
| `/clients/[id]` | Client detail | Yes (via `/clients`) | Context-dependent | Assign team, close, posting schedule – role + sometimes team. |
| `/analytics` | Analytics/reports | Yes (Director, PM, Accountant) | No | VIEW_ANALYTICS. |
| `/auth/login`, `/auth/register` | Auth | N/A (unauthenticated) | No | Not in ROUTE_PERMISSIONS. |
| `/scripts` | Scripts | Yes (Director, PM) | No | No specific actions in config (route = access). |
| `/settings` | Settings | Yes (Director only in config) | No | VIEW_SETTINGS, UPDATE_SETTINGS. Sub-areas (e.g. sidebar preferences) not enumerated. |
| `/invoicing` | Billing/invoicing | Yes (Director, PM, Accountant) | No | VIEW/CREATE/UPDATE/DELETE_INVOICE in config. |
| `/assets` | Assets | Yes (Director, PM) | No | No specific actions in config. |
| `/shoots` | Shoots list (standalone) | Yes | No | CREATE/UPDATE/DELETE/VIEW_SHOOTS, BOOK_SHOOT in config. |

**Team-scoped** means: user can open the route only if they are in the team (TeamMembership) or have a global role that sees all teams (Director, Project Manager). The plan (§11) makes this explicit and section-level permissions apply **within** these team routes.

### A.2 Actions used in code but not in RBAC config (gaps)

These are enforced **inline** in APIs or components but are **not** listed in `ACTION_PERMISSIONS`. Add them to config (or document as "context-only") so the Access Management matrix is complete.

| Action / behaviour | Where used | Current rule (code) | Recommendation |
|--------------------|------------|----------------------|----------------|
| Approve/reject leave request | `PATCH /api/leave-requests/[id]/approve` | Director, Project Manager only | Add e.g. `APPROVE_LEAVE: [DIRECTOR, PROJECT_MANAGER]` to ACTION_PERMISSIONS. |
| View leave requests / balance | Attendance, leave APIs | Director, PM, or own | Add VIEW_LEAVE_REQUESTS (and optionally VIEW_OWN_LEAVE) if you want them in the matrix. |
| Posting actions (post, mark missed, plan) | SMM/Designer posting tables, client panel | `useSocialMediaAccess()` or manager override | Add e.g. POSTING_POST, POSTING_MARK_MISSED, POSTING_PLAN and map to SMM role / team manager, or document as "section-level only" in §11 catalog. |
| Sidebar preferences (view/update) | Settings, GET/PATCH sidebar-preferences | Any authenticated? or Director? | Document who can change own sidebar vs who can manage; add VIEW/UPDATE_SIDEBAR_PREFERENCES if needed. |
| "Social media access" (SMM) | Multiple SMM/Designer components | Director, PM, or SMM team member | Already a hybrid (role + team); ensure VIEW_* and section actions for SMM are covered by section catalog (§11.6) or action list. |

Adding these to `ACTION_PERMISSIONS` (or to the section catalog for team/section actions) makes the Access Management matrix **complete** and avoids surprises when you build the UI.

### A.3 Team screen sections (by team type) – coverage

The plan (§11.2, §11.6) lists sections per team type. Below is the same list with a **screen/component** reference so every section is tied to a real place in the app.

| Team type | Section key | Display name | Where in app | Possible actions (from plan) |
|-----------|-------------|--------------|--------------|------------------------------|
| Content Creation | client_inventory | Client Inventory | Content creation team screen, client cards + inline panel | view, assign, edit_client |
| Content Creation | (shoots/calendar) | Shoots / Calendar | Same screen, shoots list + calendar | view, create, edit, etc. (shoot actions) |
| Content Creation | deadlines | Deadlines | Same screen, deadlines area | view, create, edit, delete, mark_complete, assign |
| Content Creation | weekly_todos | Weekly Todos | TeamWeeklyTodos component | view, create, edit, delete, assign |
| Content Creation | logs | Logs | TeamLogsSection | view |
| Content Creation | pipeline | Pipeline | Shoot pipeline cards (kanban) | view, edit_stage, archive |
| Social Media (SMM) | client_inventory | Client Inventory | SMM team screen | view, assign, edit_client |
| Social Media (SMM) | deadlines | Deadline Calendar / My Deadlines | SocialMediaDeadlineCalendar, etc. | view, create, edit, delete, mark_complete, assign |
| Social Media (SMM) | posting_schedule | Daily Posting / Posting Schedule | Daily posting list table/section | view, post, mark_missed, plan |
| Social Media (SMM) | logs | Logs | TeamLogsSection | view |
| Designing | designer_cards | Designer Cards | DesignerCardsSection | view, assign |
| Designing | client_inventory | Client Inventory | DesignerClientInventorySection | view, assign, edit_client |
| Designing | deadlines | Deadline Calendar / My Deadlines | SocialMediaDeadlineCalendar, DesignerDeadlinesSection | view, create, edit, delete, mark_complete, assign |
| Designing | posting_schedule | Daily Posting | DesignerDailyPostingListTable | view, post, mark_missed, plan |
| Designing | logs | Logs | TeamLogsSection | view |

All of these are covered by the **section catalog** and **TeamSectionPermission** model in §11. The "By team" view in Access Management will show and edit permissions for each of these sections per (team, role context).

### A.4 Access Management screen itself

- **Route:** `/access` — standalone Access Management screen (plan §5.2, §9).
- **Who can access:** Director only (or Director + future Access Admin).
- **Not** in ROUTE_PERMISSIONS today; add explicitly when you implement (e.g. a dedicated route and guard with `session.user.role === 'DIRECTOR'`). Optionally add `VIEW_ACCESS_MANAGEMENT` / `MANAGE_ACCESS` to ACTION_PERMISSIONS so it appears in the matrix.

### A.5 Coverage checklist (all sections and screens planned)

Use this to confirm the plan has considered everything:

- [ ] **Global routes** – All app routes listed in A.1; each mapped to ROUTE_PERMISSIONS or explicitly excluded (e.g. auth). Sub-routes under `/teams` and `/clients` covered by prefix + team-scoping.
- [ ] **Team-scoped routes** – `/teams/[id]`, `/teams/[id]/logs`, `/teams/[id]/pipeline/archived` explicitly defined as team-scoped (membership or Director/PM); plan §11.1 and A.1.
- [ ] **Team sections** – Every section on Content Creation, SMM, and Designing screens listed in §11.6 and A.3 with section key, display name, and possible actions.
- [ ] **Global actions** – All ACTION_PERMISSIONS in config mapped to at least one screen or API; gaps (leave approve, posting, sidebar prefs) listed in A.2 and added or documented.
- [ ] **Section-level actions** – Section catalog and TeamSectionPermission cover customisation per team/section/role; resolution and "By team" UI in §11.
- [ ] **Access Management screen** – Route, who can access (Director), and tabs (Roles, Matrix, Users by role, By team, Role detail, Audit) defined in §5 and §9; optional VIEW_ACCESS_MANAGEMENT in matrix.
- [ ] **Context rules** – Team membership, assignee can update own deadline status, SMM access (role + team) documented in §10 and A.2 so the matrix and docs stay in sync with code.

With this appendix, the plan explicitly ties **every route**, **every team section**, and **every action** (including gaps) to the access model, so access management is planned out across the whole application.

---

## Appendix B: Related documents

- **[UI_ACTIONS_AUDIT.md](./UI_ACTIONS_AUDIT.md)** – Screen-by-screen list of every button and actionable control: what each does, which API/function it calls, and which permission or section action it maps to. Use this to align the Permission matrix and section catalog with the real UI.
- **[ACCESS_MANAGEMENT_UI_DESIGN.md](./ACCESS_MANAGEMENT_UI_DESIGN.md)** – Frontend layout and behaviour of the Access Management screen: tabs (Roles, Permission matrix, Users by role, By team, Role detail, Audit), tables, matrix layout, filters, and “Change role” / “Edit section permissions” flows.
- **[ACCESS_MANAGEMENT_NEXT_STEPS.md](./ACCESS_MANAGEMENT_NEXT_STEPS.md)** – **Recommended implementation order:** build the Access Management screen UI first (Part A), then implement roles properly across the app (Part B: config gaps, API enforcement, UI gating). Use this as the concrete “next plan” when starting implementation.
