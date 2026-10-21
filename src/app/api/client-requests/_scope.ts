import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { inAnyTeamWhere } from "@/lib/clients/team-scope";
import { requirePermission } from "@/lib/rbac/guard";

export interface RequestScope {
  userId: string;
  role: string;
  /** null = all clients in the tenant; otherwise the only client ids the caller may see */
  clientIds: string[] | null;
}

/**
 * Authenticates the caller, checks VIEW_CLIENT_REQUESTS and works out which
 * clients they may see. DIRECTOR / PROJECT_MANAGER see every client of the
 * tenant (tenant scoping itself is automatic in src/lib/db); a TEAM_MANAGER only
 * sees clients that belong to a team they are a member of.
 */
export async function resolveRequestScope(): Promise<{ scope: RequestScope | null; response: NextResponse | null }> {
  const session = await auth();
  if (!session?.user?.id) {
    return {
      scope: null,
      response: NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      ),
    };
  }

  const role = session.user.role as string;
  const denied = requirePermission(role, "VIEW_CLIENT_REQUESTS");
  if (denied) return { scope: null, response: denied };

  if (role !== "TEAM_MANAGER") {
    return {
      response: null,
      scope: { userId: session.user.id, role, clientIds: null },
    };
  }

  const memberships = await prisma.teamMembership.findMany({
    where: { userId: session.user.id },
    select: { teamId: true },
  });
  const teamIds = memberships.map((m) => m.teamId);
  if (teamIds.length === 0) {
    return {
      response: null,
      scope: { userId: session.user.id, role, clientIds: [] },
    };
  }
  const clients = await prisma.client.findMany({
    where: inAnyTeamWhere(teamIds),
    select: { id: true },
  });
  return {
    response: null,
    scope: {
      userId: session.user.id,
      role,
      clientIds: clients.map((c) => c.id),
    },
  };
}

/** Prisma where-fragment restricting a `clientId` column to the caller's scope. */
export function clientIdFilter(scope: RequestScope) {
  return scope.clientIds === null ? {} : { clientId: { in: scope.clientIds } };
}

/** Whether the caller may act on the given client. */
export function canAccessClient(scope: RequestScope, clientId: string | null) {
  if (scope.clientIds === null) return true;
  return !!clientId && scope.clientIds.includes(clientId);
}
