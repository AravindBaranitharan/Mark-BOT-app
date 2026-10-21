/**
 * Prisma filters for "this client is on that team". A client has one primary team
 * (Client.teamId) and any number of further teams (ClientTeam rows); both count.
 */
import type { Prisma } from "@prisma/client";

/** Clients whose primary or further team matches the member filter. */
export function onTeamWhere(
  member: Prisma.TeamMembershipWhereInput,
): Prisma.ClientWhereInput {
  return {
    OR: [
      { team: { members: { some: member } } },
      { extraTeams: { some: { team: { members: { some: member } } } } },
    ],
  };
}

/** Clients that belong to this one team, as primary or further team. */
export function inTeamWhere(teamId: string): Prisma.ClientWhereInput {
  return { OR: [{ teamId }, { extraTeams: { some: { teamId } } }] };
}

/** Clients that belong to any of these teams. */
export function inAnyTeamWhere(teamIds: string[]): Prisma.ClientWhereInput {
  return { OR: [{ teamId: { in: teamIds } }, { extraTeams: { some: { teamId: { in: teamIds } } } }] };
}
