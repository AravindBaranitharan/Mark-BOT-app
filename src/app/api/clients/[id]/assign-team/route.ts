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
    // Either one team (`teamId`, the primary team; null clears every team) or the full set of
    // teams (`teamIds`). The primary team stays the same when it is still in the set.
    const wantsSet = Array.isArray(body.teamIds);
    const requestedIds: string[] = wantsSet
      ? Array.from(
          new Set(
            (body.teamIds as unknown[]).filter(
              (id): id is string => typeof id === "string" && id.length > 0,
            ),
          ),
        )
      : body.teamId
        ? [body.teamId]
        : [];
    if (requestedIds.length > 50) {
      return NextResponse.json(
        { success: false, error: "A client can have at most 50 teams" },
        { status: 400 },
      );
    }

    // Get existing client to capture old team
    const existingClient = await prisma.client.findUnique({
      where: { id: clientId },
      include: {
        team: true,
        extraTeams: { select: { teamId: true } },
      },
    });

    if (!existingClient) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    // Tenant-scoped, so a team id from another organization simply doesn't come back
    const found = requestedIds.length
      ? await prisma.team.findMany({ where: { id: { in: requestedIds } }, select: { id: true } })
      : [];
    if (found.length !== requestedIds.length) {
      return NextResponse.json(
        { success: false, error: "Team not found" },
        { status: 404 },
      );
    }

    const teamId = wantsSet
      ? requestedIds.includes(existingClient.teamId ?? "")
        ? existingClient.teamId
        : (requestedIds[0] ?? null)
      : (requestedIds[0] ?? null);
    const extraIds = wantsSet
      ? requestedIds.filter((id) => id !== teamId)
      : // Single-team call: keep the further teams, except the one that just became primary
        teamId
        ? existingClient.extraTeams.map((e) => e.teamId).filter((id) => id !== teamId)
        : [];

    const updatedClient = await prisma.$transaction(async (tx) => {
      await tx.clientTeam.deleteMany({ where: { clientId } });
      if (extraIds.length > 0) {
        await tx.clientTeam.createMany({
          data: extraIds.map((id) => ({ clientId, teamId: id })),
          skipDuplicates: true,
        });
      }
      return tx.client.update({
        where: { id: clientId },
        data: { teamId: teamId || null },
        include: {
          team: true,
          extraTeams: { select: { team: { select: { id: true, name: true, color: true } } } },
        },
      });
    });

    // Invalidate client cache FIRST to ensure fresh data on next fetch
    const touchedTeams = new Set<string>([
      ...(existingClient.teamId ? [existingClient.teamId] : []),
      ...existingClient.extraTeams.map((e) => e.teamId),
      ...(teamId ? [teamId] : []),
      ...extraIds,
    ]);
    for (const id of touchedTeams) await invalidateClientCache(id, clientId);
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
