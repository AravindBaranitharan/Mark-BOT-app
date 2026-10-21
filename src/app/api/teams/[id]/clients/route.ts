import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateClientCache, invalidateManyClientCaches } from "@/lib/cache/clients";
import { hasPermission } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: teamId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;
    if (!hasPermission(userRole, "ASSIGN_CLIENT_TO_TEAM")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 }
      );
    }

    // One client (`clientId`) or several at once (`clientIds`)
    const body = await request.json();
    const requested: unknown[] = Array.isArray(body.clientIds)
      ? body.clientIds
      : body.clientId
        ? [body.clientId]
        : [];
    const clientIds = Array.from(
      new Set(requested.filter((id): id is string => typeof id === "string" && id.length > 0)),
    );

    if (clientIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "Client ID is required" },
        { status: 400 }
      );
    }
    if (clientIds.length > 200) {
      return NextResponse.json(
        { success: false, error: "You can assign at most 200 clients at a time" },
        { status: 400 }
      );
    }

    const team = await prisma.team.findUnique({ where: { id: teamId } });
    if (!team) {
      return NextResponse.json(
        { success: false, error: "Team not found" },
        { status: 404 }
      );
    }

    // Tenant-scoped, so ids from another organization simply don't come back
    const clients = await prisma.client.findMany({
      where: { id: { in: clientIds } },
      select: { id: true, name: true, teamId: true },
    });
    if (clients.length !== clientIds.length) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 }
      );
    }

    // Directors and PMs may place any client anywhere. A team manager may only fill a team they
    // manage, and only with clients that are unassigned or already on a team they manage;
    // otherwise they could pull any client into their team and read its data.
    if (userRole === "TEAM_MANAGER") {
      const managed = await prisma.teamMembership.findMany({
        where: { userId: session.user.id, role: "manager" },
        select: { teamId: true },
      });
      const managedIds = new Set(managed.map((m) => m.teamId));
      const movesAllowed =
        managedIds.has(teamId) &&
        clients.every((c) => !c.teamId || managedIds.has(c.teamId));
      if (!movesAllowed) {
        return NextResponse.json(
          { success: false, error: "You can only assign clients to a team you manage" },
          { status: 403 },
        );
      }
    }

    // A client can have several teams: one with no team gets this as its primary team, one
    // already on another team keeps it and gains this one as a further team.
    const unassignedIds = clients.filter((c) => !c.teamId).map((c) => c.id);
    const addAsFurtherIds = clients.filter((c) => c.teamId && c.teamId !== teamId).map((c) => c.id);
    await prisma.$transaction([
      prisma.client.updateMany({ where: { id: { in: unassignedIds } }, data: { teamId } }),
      prisma.clientTeam.createMany({
        data: addAsFurtherIds.map((clientId) => ({ clientId, teamId })),
        skipDuplicates: true,
      }),
    ]);

    await invalidateManyClientCaches(clients.map((c) => c.id));
    try {
      for (const client of clients) {
        await publish("clients:updated", { type: "team_assigned", clientId: client.id, teamId });
        await publish(`clients:team:${teamId}`, { type: "client_assigned", clientId: client.id });
      }
    } catch (e) {
      // Non-fatal
    }

    await createActivityLog({
      userId: session.user.id,
      action: "client_assigned",
      entityType: "team",
      entityId: teamId,
      description:
        clients.length === 1
          ? `Assigned client "${clients[0].name}" to team "${team.name}"`
          : `Assigned ${clients.length} clients to team "${team.name}": ${clients.map((c) => c.name).join(", ")}`,
      metadata: {
        teamId,
        clientIds,
      },
    });

    return NextResponse.json({
      success: true,
      message:
        clients.length === 1
          ? "Client assigned to team successfully"
          : `${clients.length} clients assigned to team successfully`,
      count: clients.length,
    });
  } catch (error) {
    logger.error("Assign client error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
