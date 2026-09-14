import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateClientCache } from "@/lib/cache/clients";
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

    const { clientId } = await request.json();

    if (!clientId) {
      return NextResponse.json(
        { success: false, error: "Client ID is required" },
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

    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 }
      );
    }

    const previousTeamId = client.teamId ?? undefined;

    await prisma.client.update({
      where: { id: clientId },
      data: { teamId },
    });

    await invalidateClientCache(previousTeamId, clientId);
    await invalidateClientCache(teamId, clientId);
    try {
      await publish("clients:updated", { type: "team_assigned", clientId, teamId });
      await publish(`clients:team:${teamId}`, { type: "client_assigned", clientId });
      if (previousTeamId) {
        await publish(`clients:team:${previousTeamId}`, { type: "client_removed", clientId });
      }
    } catch (e) {
      // Non-fatal
    }

    await createActivityLog({
      userId: session.user.id,
      action: "client_assigned",
      entityType: "team",
      entityId: teamId,
      description: `Assigned client "${client.name}" to team "${team.name}"`,
      metadata: {
        teamId,
        clientId,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Client assigned to team successfully",
    });
  } catch (error) {
    logger.error("Assign client error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
