import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { onTeamWhere } from "@/lib/clients/team-scope";

/** Directors and Project Managers see every client in their organization. */
const ORG_WIDE_ROLES: UserRole[] = [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER];

/**
 * Whether this user may open the client's sales/onboarding data (case sheet,
 * onboarding notes). The Prisma client already scopes `client` lookups to the
 * caller's organization; on top of that, team managers and members must be
 * assigned to the client (same assignment rules as the Tasks board, but closed
 * or inactive clients stay readable).
 */
export async function canAccessClientData(
  userId: string,
  role: UserRole,
  clientId: string,
): Promise<{ id: string; name: string; organizationId: string | null } | null> {
  const where: Prisma.ClientWhereInput = ORG_WIDE_ROLES.includes(role)
    ? { id: clientId }
    : {
        id: clientId,
        OR: [
          ...(onTeamWhere({ userId }).OR as Prisma.ClientWhereInput[]),
          { socialMediaManagerAssignment: { managerId: userId } },
          { designerAssignment: { designerId: userId } },
          { boardTasks: { some: { assigneeId: userId } } },
        ],
      };
  return prisma.client.findFirst({
    where,
    select: { id: true, name: true, organizationId: true },
  });
}
