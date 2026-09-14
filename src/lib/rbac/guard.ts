import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import {
  ACTION_PERMISSIONS,
  canEditOwnResource,
  canPerformAction,
} from "@/lib/rbac/config";

export type Action = keyof typeof ACTION_PERMISSIONS;

/**
 * Shared RBAC guard for write-path API routes (see
 * docs/security/ARCHITECTURE-SECURITY-FINDINGS.md #4 — "RBAC action-permission
 * matrix is dead code"). Wires ACTION_PERMISSIONS/canPerformAction() into
 * every mutating route instead of each route hand-rolling its own role array.
 *
 * Pure boolean check — use this when a route's authorization is more than a
 * flat role list (e.g. "DIRECTOR/PM, OR a TEAM_MANAGER of this specific
 * team", OR an assignment/ownership carve-out). Compose it with the extra
 * condition instead of losing that nuance:
 *
 *   if (!hasPermission(role, "UPDATE_SHOOT") && !isOwnTeamManager) {
 *     return NextResponse.json({ success: false, error: "..." }, { status: 403 });
 *   }
 */
export function hasPermission(role: UserRole | string, action: Action): boolean {
  return canPerformAction(role as UserRole, action);
}

/**
 * Convenience wrapper for the common case: a route is gated purely by role,
 * with no per-instance ownership/team carve-out. Returns a 403 NextResponse
 * when the role isn't allowed, or null when it's fine to proceed.
 *
 *   const permError = requirePermission(session.user.role, "CREATE_CLIENT");
 *   if (permError) return permError;
 */
export function requirePermission(
  role: UserRole | string,
  action: Action,
): NextResponse | null {
  if (hasPermission(role, action)) return null;
  return NextResponse.json(
    { success: false, error: "Insufficient permissions" },
    { status: 403 },
  );
}

/**
 * Same as requirePermission(), but also allows the caller when they own the
 * resource being mutated (see canEditOwnResource() — e.g. a TEAM_MEMBER
 * updating their own todo/task). Pass the resource's owning user id (e.g.
 * `assigneeId`/`assignedToId`); pass null/undefined if there's no single
 * owning user for this resource (falls back to a plain role check).
 */
export function requirePermissionOrOwner(
  role: UserRole | string,
  action: Action,
  resourceUserId: string | null | undefined,
  currentUserId: string,
): NextResponse | null {
  const allowed = resourceUserId
    ? canEditOwnResource(role as UserRole, action, resourceUserId, currentUserId)
    : hasPermission(role, action);
  if (allowed) return null;
  return NextResponse.json(
    { success: false, error: "Insufficient permissions" },
    { status: 403 },
  );
}
