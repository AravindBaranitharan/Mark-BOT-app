import { UserRole } from "@prisma/client";

/**
 * Roles a tenant user can be given from the staff screens. SUPER_ADMIN is the
 * platform owner (it bypasses tenant scoping) and CLIENT is a portal login, so
 * neither can ever be handed out here, not even by a Director.
 */
export const ASSIGNABLE_STAFF_ROLES: UserRole[] = [
  UserRole.UNASSIGNED,
  UserRole.DIRECTOR,
  UserRole.PROJECT_MANAGER,
  UserRole.TEAM_MANAGER,
  UserRole.TEAM_MEMBER,
  UserRole.ACCOUNTANT,
];

/** Accounts only a Director may edit: they outrank everyone else. */
const DIRECTOR_ONLY_TARGETS: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.DIRECTOR,
  UserRole.PROJECT_MANAGER,
];

/** Narrow an arbitrary request value to a real UserRole, or null. */
export function parseUserRole(value: unknown): UserRole | null {
  return typeof value === "string" &&
    (Object.values(UserRole) as string[]).includes(value)
    ? (value as UserRole)
    : null;
}

/**
 * May `actor` give someone the `target` role (when creating staff, or when a
 * role change is otherwise allowed)? Returns an error message, or null.
 *  - Never SUPER_ADMIN or CLIENT.
 *  - Directors may assign any other role.
 *  - Everyone else (Team Managers, Project Managers, ...) may only hand out the
 *    lowest roles, so nobody can create or promote someone above themselves.
 */
export function checkCanAssignRole(
  actor: UserRole,
  target: UserRole,
): string | null {
  if (!ASSIGNABLE_STAFF_ROLES.includes(target)) {
    return "That role can't be assigned here";
  }
  if (actor === UserRole.DIRECTOR) return null;
  if (target === UserRole.TEAM_MEMBER || target === UserRole.UNASSIGNED) {
    return null;
  }
  return "Only Directors can assign that role";
}

/**
 * May `actor` edit an existing account whose current role is `targetRole`?
 * Stops a Team Manager from rewriting a Director's or Project Manager's
 * profile (email, pay, team), which would otherwise be an account-takeover path.
 */
export function checkCanModifyUser(
  actor: UserRole,
  targetRole: UserRole,
): string | null {
  if (targetRole === UserRole.SUPER_ADMIN) {
    return "That account can't be edited here";
  }
  if (actor === UserRole.DIRECTOR) return null;
  return DIRECTOR_ONLY_TARGETS.includes(targetRole)
    ? "Only Directors can edit a Director or Project Manager"
    : null;
}
