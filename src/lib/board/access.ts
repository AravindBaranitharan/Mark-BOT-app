import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { onTeamWhere } from "@/lib/clients/team-scope";

/** Everyone who can open the Tasks board. */
export const BOARD_ROLES: UserRole[] = [
  UserRole.DIRECTOR,
  UserRole.PROJECT_MANAGER,
  UserRole.TEAM_MANAGER,
  UserRole.TEAM_MEMBER,
];

/** "Team Lead and higher": manage columns, reassign tasks, delete any task. */
export const BOARD_LEAD_ROLES: UserRole[] = [
  UserRole.DIRECTOR,
  UserRole.PROJECT_MANAGER,
  UserRole.TEAM_MANAGER,
];

/** Roles that see every client board in the organization. */
const BOARD_ORG_WIDE_ROLES: UserRole[] = [
  UserRole.DIRECTOR,
  UserRole.PROJECT_MANAGER,
];

export function canUseBoard(role: UserRole): boolean {
  return BOARD_ROLES.includes(role);
}

export function isBoardLead(role: UserRole): boolean {
  return BOARD_LEAD_ROLES.includes(role);
}

function seesAllClients(role: UserRole): boolean {
  return BOARD_ORG_WIDE_ROLES.includes(role);
}

/**
 * A staff member is "assigned" to a client when they are on the client's team,
 * its social media manager or designer, or already own a task on its board.
 * Prisma scopes every query here to the caller's organization.
 */
function assignedToClient(userId: string): Prisma.ClientWhereInput {
  return {
    OR: [
      ...(onTeamWhere({ userId }).OR as Prisma.ClientWhereInput[]),
      { socialMediaManagerAssignment: { managerId: userId } },
      { designerAssignment: { designerId: userId } },
      { boardTasks: { some: { assigneeId: userId } } },
    ],
  };
}

function openClientWhere(
  userId: string,
  role: UserRole,
): Prisma.ClientWhereInput {
  return {
    isActive: true,
    isClosed: false,
    ...(seesAllClients(role) ? {} : assignedToClient(userId)),
  };
}

/** True when this user may open the board of the given client. */
export async function canAccessClientBoard(
  userId: string,
  role: UserRole,
  clientId: string,
): Promise<boolean> {
  if (!canUseBoard(role)) return false;
  const client = await prisma.client.findFirst({
    where: { id: clientId, ...openClientWhere(userId, role) },
    select: { id: true },
  });
  return client != null;
}

/**
 * True when this user may work with the client's data outside the board (topics,
 * team). Directors and Project Managers see every client in the organization;
 * everyone else must be assigned to the client (same rule as the board). Unlike
 * the board this also allows closed and inactive clients, so their history stays
 * reachable by the people who managed them.
 */
export async function canAccessClientData(
  userId: string,
  role: UserRole,
  clientId: string,
): Promise<boolean> {
  const client = await prisma.client.findFirst({
    where: {
      id: clientId,
      ...(seesAllClients(role) ? {} : assignedToClient(userId)),
    },
    select: { id: true },
  });
  return client != null;
}

/** Clients that appear in the board's client switcher for this user. */
export async function listBoardClients(userId: string, role: UserRole) {
  if (!canUseBoard(role)) return [];

  const clients = await prisma.client.findMany({
    where: openClientWhere(userId, role),
    select: {
      id: true,
      name: true,
      company: true,
      team: { select: { id: true, name: true } },
    },
    orderBy: { name: "asc" },
  });
  if (clients.length === 0) return [];

  // Open-task counts: tasks that are not in a "done" column
  const counts = await prisma.boardTask.groupBy({
    by: ["clientId"],
    where: {
      clientId: { in: clients.map((c) => c.id) },
      column: { isDone: false },
    },
    _count: { _all: true },
  });
  const openByClient = new Map(counts.map((c) => [c.clientId, c._count._all]));

  return clients.map((c) => ({
    id: c.id,
    name: c.name,
    company: c.company,
    team: c.team,
    openTasks: openByClient.get(c.id) ?? 0,
  }));
}

/**
 * Teams the user is a member of, with how many open clients each has. Lets the
 * switcher show "Alpha" even when Alpha has no clients yet, instead of a board
 * that looks like the user has no access.
 */
export async function listMyTeams(userId: string, role: UserRole) {
  if (!canUseBoard(role)) return [];

  const memberships = await prisma.teamMembership.findMany({
    where: { userId, team: { isActive: true } },
    select: {
      team: {
        select: {
          id: true,
          name: true,
          displayOrder: true,
          clients: {
            where: { isActive: true, isClosed: false },
            select: { id: true },
          },
        },
      },
    },
  });

  return memberships
    .map((m) => m.team)
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((team) => ({
      id: team.id,
      name: team.name,
      clientCount: team.clients.length,
    }));
}

/**
 * Staff a task on this client's board can be assigned to: the client's team,
 * its social media manager and designer, plus Directors and Project Managers.
 */
export async function listAssignableUsers(clientId: string) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { teamId: true },
  });
  if (!client) return [];

  const or: Prisma.UserWhereInput[] = [
    { role: { in: BOARD_ORG_WIDE_ROLES } },
    { socialMediaManagedClients: { some: { clientId } } },
    { designerAssignedClients: { some: { clientId } } },
  ];
  if (client.teamId) {
    or.push({ teamMemberships: { some: { teamId: client.teamId } } });
  }

  return prisma.user.findMany({
    where: { isActive: true, role: { in: BOARD_ROLES }, OR: or },
    select: { id: true, name: true, email: true, avatar: true, role: true },
    orderBy: { name: "asc" },
  });
}
