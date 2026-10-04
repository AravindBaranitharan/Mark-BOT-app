import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";

/** True when the user holds the "manager" membership of this team. */
export async function managesTeam(
  userId: string,
  teamId: string,
): Promise<boolean> {
  const membership = await prisma.teamMembership.findFirst({
    where: { userId, teamId, role: "manager" },
    select: { id: true },
  });
  return membership != null;
}

/**
 * Who may add people to a team (and set their team role):
 *  - Directors and Project Managers: any team, via MANAGE_TEAM_MEMBERS.
 *  - Team Managers: only teams they manage themselves.
 * Returns an error message, or null when allowed.
 */
export async function checkCanAddTeamMember(
  userId: string,
  role: UserRole,
  teamId: string,
): Promise<string | null> {
  if (hasPermission(role, "MANAGE_TEAM_MEMBERS")) return null;
  if (!hasPermission(role, "ADD_TEAM_MEMBER")) return "Insufficient permissions";
  return (await managesTeam(userId, teamId))
    ? null
    : "You can only add members to teams you manage";
}

/**
 * A Team Manager may only bring in staff who are not on any team yet. Moving
 * someone off another team stays with Directors and Project Managers.
 * Returns an error message, or null when allowed.
 */
export async function checkStaffIsUnassigned(
  staffId: string,
  teamId: string,
): Promise<string | null> {
  const elsewhere = await prisma.teamMembership.count({
    where: { userId: staffId, teamId: { not: teamId } },
  });
  return elsewhere === 0
    ? null
    : "That person is already on another team. Ask a Director or Project Manager to move them.";
}
