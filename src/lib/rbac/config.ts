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
  ],
  [UserRole.TEAM_MEMBER]: [
    "/dashboard",
    "/teams",
    "/assets",
    "/check-in",
    "/leave-balance",
    "/content-pipeline",
  ],
  [UserRole.ACCOUNTANT]: [
    "/dashboard",
    "/analytics",
    "/invoicing",
    "/salary",
    "/check-in",
    "/leave-balance",
  ],
  [UserRole.CLIENT]: [
    "/client-portal",
    "/check-in",
  ],
  [UserRole.UNASSIGNED]: [],
  [UserRole.SUPER_ADMIN]: ["/super-admin"],
};

/**
 * Action-based permissions
 * Defines what actions each role can perform
 */
export const ACTION_PERMISSIONS = {
  // Team Management
  CREATE_TEAM: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  UPDATE_TEAM: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  DELETE_TEAM: [UserRole.DIRECTOR],
  VIEW_TEAMS: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ],
  MANAGE_TEAM_MEMBERS: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],

  // Client Management
  CREATE_CLIENT: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  UPDATE_CLIENT: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  DELETE_CLIENT: [UserRole.DIRECTOR],
  VIEW_CLIENTS: [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ],

  // Staff Management
  CREATE_STAFF: [UserRole.DIRECTOR],
  UPDATE_STAFF: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  DELETE_STAFF: [UserRole.DIRECTOR],
  VIEW_STAFF: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
  MANAGE_STAFF_ACCOUNTS: [UserRole.DIRECTOR],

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
  DELETE_DEADLINE: [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER],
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
