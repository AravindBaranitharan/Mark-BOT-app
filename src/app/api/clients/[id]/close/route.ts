import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";
import { publish } from "@/lib/pubsub";
import { invalidateClientCache } from "@/lib/cache/clients";
import { invalidateDashboardStats } from "@/lib/cache/dashboard-stats";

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

    // Only Directors and Project Managers can close clients
    if (!hasPermission(userRole, "UPDATE_CLIENT")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const { id: clientId } = await context.params;

    // Get existing client to capture old values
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

    // Update the client to mark as closed and inactive
    const updatedClient = await prisma.client.update({
      where: { id: clientId },
      data: {
        isClosed: true,
        isActive: false, // Set inactive when closing
      },
      include: {
        team: true,
      },
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "closed",
      entityType: "client",
      entityId: clientId,
      description: `Closed client "${existingClient.name}"`,
      metadata: {
        clientId,
        clientName: existingClient.name,
      },
      oldValues: {
        isClosed: existingClient.isClosed,
        isActive: existingClient.isActive,
      },
      newValues: {
        isClosed: updatedClient.isClosed,
        isActive: updatedClient.isActive,
      },
      teamId: existingClient.teamId || undefined,
    });

    // Invalidate caches so subsequent /api/clients and dashboard stats reflect closure
    await invalidateClientCache(updatedClient.teamId || undefined, clientId);
    await invalidateDashboardStats();

    // Publish to Redis for SSE so dashboards/client lists update in real time
    try {
      await publish("clients:updated", {
        client: updatedClient,
        userId: session.user.id,
      });
      if (updatedClient.teamId) {
        await publish(`clients:team:${updatedClient.teamId}`, {
          client: updatedClient,
          type: "updated",
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish client closed event:", error);
    }

    return NextResponse.json({
      success: true,
      data: updatedClient,
      message: "Client closed successfully",
    });
  } catch (error) {
    logger.error("Close client error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
