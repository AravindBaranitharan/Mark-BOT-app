import { UserRole } from "@prisma/client";

/**
 * Route-based access control configuration
 * Defines which routes each role can access
 */
export const ROUTE_PERMISSIONS: Record<UserRole, string[]> = {
  [UserRole.DIRECTOR]: [
    "/dashboard",
    "/analytics",
    "/teams",
    "/staff",
    "/clients",
    "/pipeline",
    "/calendar",
    "/assets",
    "/invoicing",
    "/salary",
    "/settings",
    "/logs",
    "/scripts",
    "/shoots",
    "/attendance",
    "/check-in",
    "/leave-balance",
    "/content-pipeline",
    "/client-requests",
    "/tasks",
    "/leads",
    "/content-dashboard",
  ],
  [UserRole.PROJECT_MANAGER]: [
    "/dashboard",
    "/analytics",
    "/teams",
    "/staff",
    "/clients",
    "/pipeline",
    "/calendar",
    "/assets",
    "/invoicing",
    "/settings",
    "/logs",
    "/scripts",
    "/shoots",
    "/attendance",
    "/check-in",
    "/leave-balance",
    "/content-pipeline",
    "/client-requests",
    "/tasks",
    "/leads",
    "/content-dashboard",
  ],
  [UserRole.TEAM_MANAGER]: [
    "/dashboard",
    "/calendar",
    "/logs",
    "/teams",
    "/shoots",
    "/assets",
    "/check-in",
    "/leave-balance",
    "/content-pipeline",
    "/client-requests",
    "/tasks",
    "/leads",
    "/content-dashboard",
    "/my-work",
  ],
  [UserRole.TEAM_MEMBER]: [
    "/dashboard",
    "/teams",
    "/assets",
    "/check-in",
    "/leave-balance",
    "/content-pipeline",
    "/tasks",
    "/leads",
    "/my-work",
  ],
  [UserRole.ACCOUNTANT]: [
    "/dashboard",
    "/analytics",
    "/invoicing",
    "/salary",
    "/check-in",
    "/leave-balance",
  ],
  [UserRole.CLIENT]: ["/client-portal"],
  [UserRole.UNASSIGNED]: [],
  [UserRole.SUPER_ADMIN]: ["/super-admin"],
};

/**
 * Action-based permissions
 * Defines what actions each role can perform
 */
export const ACTION_PERMISSIONS = {
  // Team Management
  // NOTE: this matrix previously said DIRECTOR+PROJECT_MANAGER could create a
  // team, but teams/route.ts POST has only ever allowed DIRECTOR. Corrected
  // to match the route's actual (live) behavior rather than silently grant
  // PROJECT_MANAGER a new capability — revisit if PM should be able to create
  // teams.
  CREATE_TEAM: [UserRole.DIRECTOR],
  UPDATE_TEAM: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  DELETE_TEAM: [UserRole.DIRECTOR],
  VIEW_TEAMS: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ],
  MANAGE_TEAM_MEMBERS: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  // Adding people to a team and setting their team role. A TEAM_MANAGER gets
  // this only for teams they manage (see src/lib/teams/member-access.ts), and
  // only for plain members who are not already on another team.
  ADD_TEAM_MEMBER: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  // Assigning/unassigning a client to a team (teams/[id]/clients) — a
  // TEAM_MANAGER is allowed here even though they can't edit the team itself.
  ASSIGN_CLIENT_TO_TEAM: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  MANAGE_TEAM_TYPES: [UserRole.DIRECTOR],

  // Client Management
  // Team managers and members can add clients too (a client they add defaults to their own team).
  CREATE_CLIENT: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ],
  // Covers clients/[id] PUT, assign-team, close, reopen, posting-schedule —
  // all already required exactly DIRECTOR+PROJECT_MANAGER.
  UPDATE_CLIENT: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  DELETE_CLIENT: [UserRole.DIRECTOR],
  VIEW_CLIENTS: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ],
  // Client portal login accounts (create/reset-password/deactivate). Some of
  // these call sites already enforced this; client-accounts/route.ts and
  // client-accounts/[id]/route.ts had NO check at all before this fix.
  MANAGE_CLIENT_ACCOUNT: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  MANAGE_CLIENT_VOICE_PROFILE: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],

  // Staff Management
  // NOTE: matrix previously said only DIRECTOR could create/update staff, but
  // staff/route.ts POST and staff/[id]/route.ts PUT have only ever allowed
  // DIRECTOR + TEAM_MANAGER (never PROJECT_MANAGER). Corrected to match the
  // routes' actual (live) behavior.
  CREATE_STAFF: [UserRole.DIRECTOR, UserRole.TEAM_MANAGER],
  UPDATE_STAFF: [UserRole.DIRECTOR, UserRole.TEAM_MANAGER],
  DELETE_STAFF: [UserRole.DIRECTOR],
  VIEW_STAFF: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  // Deactivate/reactivate/reset-password/create-login-account — DIRECTOR only.
  MANAGE_STAFF_ACCOUNTS: [UserRole.DIRECTOR],
  // Marking a staff member as terminated/resigned (staff/[id]/close) — a
  // softer action than DELETE_STAFF, allowed for PROJECT_MANAGER too.
  CLOSE_STAFF: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  CREATE_USER: [UserRole.DIRECTOR],
  // Changing an existing user's system role (staff/[id] PUT) — DIRECTOR only,
  // so nobody can promote themselves or someone else above their own level.
  CHANGE_USER_ROLE: [UserRole.DIRECTOR],

  // Shoots Management
  CREATE_SHOOT: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  UPDATE_SHOOT: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  DELETE_SHOOT: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  VIEW_SHOOTS: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ],
  BOOK_SHOOT: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],

  // Topics (shoot content planning) — no check existed anywhere before this
  // fix; aligned with the CREATE/UPDATE_SHOOT role tier since topics belong
  // to a shoot and are managed by the same roles.
  CREATE_TOPIC: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  UPDATE_TOPIC: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  DELETE_TOPIC: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],

  // Reels (shoot deliverables) — no check existed anywhere before this fix;
  // same production-role tier as shoots/topics.
  CREATE_REEL: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  UPDATE_REEL: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  DELETE_REEL: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],

  // Assigning a client to a designer/social-media manager. DIRECTOR/PM can
  // assign anyone; the route separately allows a designer/manager to assign
  // themselves (self-assignment isn't a flat role grant, so it's layered on
  // top of this permission at the call site — see designers/* and
  // social-media/managers/* routes).
  ASSIGN_CLIENT_TO_DESIGNER: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  ASSIGN_CLIENT_TO_SM_MANAGER: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],

  // Deadlines Management
  CREATE_DEADLINE: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  UPDATE_DEADLINE: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  // NOTE: matrix previously said only DIRECTOR+PROJECT_MANAGER could delete a
  // deadline, but deadlines/[id]/route.ts DELETE has only ever also allowed
  // TEAM_MANAGER. Corrected to match the route's actual (live) behavior.
  DELETE_DEADLINE: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  MARK_DEADLINE: [
    UserRole.TEAM_MANAGER,
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
  ],

  // Todos Management
  CREATE_TODO: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  UPDATE_TODO: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    // Team members can only update their own todos
  ],
  DELETE_TODO: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  VIEW_TODOS: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ],
  ASSIGN_TODO: [
    UserRole.TEAM_MANAGER,
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
  ],

  // Tasks (Kanban pipeline) — no check existed anywhere before this fix
  // (web or mobile). Creation/deletion aligned with the CREATE/DELETE_TODO
  // role tier (same production-management shape as daily todos). Updating a
  // task's own status is additionally allowed for the assignee themselves —
  // see canEditOwnResource() below, mirroring the existing UPDATE_TODO
  // own-resource carve-out.
  CREATE_TASK: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ],
  UPDATE_TASK: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    // Assignees can update their own task — see canEditOwnResource().
  ],
  DELETE_TASK: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],

  // Attendance admin actions (bulk import, excusing defaulters, and marking
  // someone else's attendance/leave-approval) — DIRECTOR+PROJECT_MANAGER only.
  // Marking your OWN attendance/hourly-check-in needs no role gate at all
  // (any authenticated user may always do that) so it isn't wired through
  // this guard.
  MANAGE_ATTENDANCE: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  APPROVE_LEAVE_REQUEST: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],

  // Calendar events — no check existed before this fix; aligned with the
  // ROUTE_PERMISSIONS page access for "/calendar" (DIRECTOR, PROJECT_MANAGER,
  // TEAM_MANAGER — TEAM_MEMBER/ACCOUNTANT/CLIENT don't have the page at all).
  CREATE_CALENDAR_EVENT: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],

  // Salary (finance) — mirrors the existing invoicing role tier.
  MANAGE_SALARY: [UserRole.DIRECTOR, UserRole.ACCOUNTANT],
  DELETE_SALARY_ADVANCE: [UserRole.DIRECTOR],

  // AI video scripts — no check existed before this fix; aligned with the
  // ROUTE_PERMISSIONS page access for "/scripts" (DIRECTOR, PROJECT_MANAGER
  // only). Also closes the gap in finding #6 (scripts/generate/route.ts had
  // no role check despite being restricted to this same tier in the UI).
  MANAGE_SCRIPTS: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],

  // Posting records (social media scheduling) — the per-record status update
  // additionally allows any member of the social-media-marketing team (see
  // posting-records/[id]/status/route.ts), layered on top of this baseline.
  UPDATE_POSTING_RECORD_STATUS: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  // Bulk-generating a month of posting-record placeholders had no check at
  // all before this fix; treated as an admin/setup action.
  GENERATE_POSTING_RECORDS: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],

  // Logs
  VIEW_LOGS: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ],
  VIEW_ALL_LOGS: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  VIEW_TEAM_LOGS: [UserRole.TEAM_MANAGER, UserRole.TEAM_MEMBER],

  // Settings
  VIEW_SETTINGS: [UserRole.DIRECTOR],
  UPDATE_SETTINGS: [UserRole.DIRECTOR],

  // Invoicing
  VIEW_INVOICES: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.ACCOUNTANT,
  ],
  CREATE_INVOICE: [UserRole.DIRECTOR, UserRole.ACCOUNTANT],
  UPDATE_INVOICE: [UserRole.DIRECTOR, UserRole.ACCOUNTANT],
  DELETE_INVOICE: [UserRole.DIRECTOR],

  // Analytics
  VIEW_ANALYTICS: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.ACCOUNTANT,
  ],

  // Assets — creation/upload is intentionally open to any authenticated user
  // (matches existing design: anyone can submit a deliverable for review).
  // Editing/deleting an existing asset already required exactly this tier.
  UPDATE_ASSET: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
  DELETE_ASSET: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],

  // Client Requests inbox (approvals, reschedules, comments, uploads from the
  // client portal). TEAM_MANAGER is further limited to their teams clients at
  // the route level.
  VIEW_CLIENT_REQUESTS: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
  ],
} as const;

/**
 * Check if a role has access to a specific route
 */
export function canAccessRoute(role: UserRole, pathname: string): boolean {
  const allowedRoutes = ROUTE_PERMISSIONS[role] || [];

  // If no routes configured, deny access
  if (allowedRoutes.length === 0) {
    return false;
  }

  // Check if pathname starts with any allowed route
  return allowedRoutes.some((route) => pathname.startsWith(route));
}

/**
 * Check if a role can perform a specific action
 */
export function canPerformAction(
  role: UserRole,
  action: keyof typeof ACTION_PERMISSIONS,
): boolean {
  const allowedRoles = (ACTION_PERMISSIONS[action] || []) as UserRole[];
  return allowedRoles.includes(role);
}

/**
 * Check if a user can edit their own resource
 * This is used for cases like team members editing their own todos
 */
export function canEditOwnResource(
  role: UserRole,
  action: keyof typeof ACTION_PERMISSIONS,
  resourceUserId: string,
  currentUserId: string,
): boolean {
  // If user owns the resource, allow edit for specific actions
  if (resourceUserId === currentUserId) {
    // Team members can edit their own todos
    if (action === "UPDATE_TODO" && role === UserRole.TEAM_MEMBER) {
      return true;
    }
    // Any role can update a task they're the assignee of (e.g. marking their
    // own task done) — same shape as the UPDATE_TODO carve-out above.
    if (action === "UPDATE_TASK") {
      return true;
    }
  }

  // Otherwise, check standard permissions
  return canPerformAction(role, action);
}

/**
 * Get roles that can access a specific route
 */
export function getRolesForRoute(pathname: string): UserRole[] {
  const roles: UserRole[] = [];

  Object.entries(ROUTE_PERMISSIONS).forEach(([role, routes]) => {
    if (routes.some((route) => pathname.startsWith(route))) {
      roles.push(role as UserRole);
    }
  });

  return roles;
}
