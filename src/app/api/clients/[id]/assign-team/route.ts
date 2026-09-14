import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";
import { invalidateClientCache } from "@/lib/cache/clients";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;

    // Only Directors and Project Managers can assign teams
    if (!hasPermission(userRole, "UPDATE_CLIENT")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const { id: clientId } = await context.params;
    const body = await request.json();
    const { teamId } = body;

    // Get existing client to capture old team
    const existingClient = await prisma.client.findUnique({
      where: { id: clientId },
      include: {
        team: true,
      },
    });

    if (!existingClient) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    // Update the client's team
    const updatedClient = await prisma.client.update({
      where: { id: clientId },
      data: {
        teamId: teamId || null,
      },
      include: {
        team: true,
      },
    });

    // Invalidate client cache FIRST to ensure fresh data on next fetch
    await invalidateClientCache(existingClient.teamId || undefined, clientId);
    await invalidateClientCache(updatedClient.teamId || undefined, clientId);
    await invalidateClientCache(undefined, clientId);

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "team_assigned",
      entityType: "client",
      entityId: clientId,
      description: `Assigned client "${existingClient.name}" to team "${updatedClient.team?.name || "None"}"`,
      metadata: {
        clientId,
        clientName: existingClient.name,
        oldTeamId: existingClient.teamId,
        newTeamId: updatedClient.teamId,
        oldTeamName: existingClient.team?.name,
        newTeamName: updatedClient.team?.name,
      },
      oldValues: {
        teamId: existingClient.teamId,
      },
      newValues: {
        teamId: updatedClient.teamId,
      },
      teamId: updatedClient.teamId || undefined,
    });

    return NextResponse.json({
      success: true,
      data: updatedClient,
      message: "Team assignment updated successfully",
    });
  } catch (error) {
    logger.error("Team assignment error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
