import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{
    id: string;
    clientId: string;
  }>;
};

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id: teamId, clientId } = await context.params;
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

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      include: { extraTeams: { select: { teamId: true }, orderBy: { createdAt: "asc" } } },
    });
    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 }
      );
    }

    // Take the client off this team only. If this was its primary team, the next team (if any)
    // becomes the primary one.
    if (client.teamId === teamId) {
      const [next] = client.extraTeams.map((e) => e.teamId);
      await prisma.$transaction([
        prisma.clientTeam.deleteMany({ where: { clientId, teamId: next ?? "" } }),
        prisma.client.update({ where: { id: clientId }, data: { teamId: next ?? null } }),
      ]);
    } else {
      await prisma.clientTeam.deleteMany({ where: { clientId, teamId } });
    }

    await createActivityLog({
      userId: session.user.id,
      action: "client_removed",
      entityType: "team",
      entityId: teamId,
      description: `Removed client "${client.name}" from the team`,
      metadata: {
        teamId,
        clientId,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Client removed from team successfully",
    });
  } catch (error) {
    logger.error("Remove client error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

