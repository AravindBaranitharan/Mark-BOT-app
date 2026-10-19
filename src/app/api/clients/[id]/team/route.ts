import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { canAccessClientData } from "@/lib/board/access";

type RouteContext = { params: Promise<{ id: string }> };

const userSelect = { id: true, name: true, email: true, avatar: true } as const;

// GET - the client's assigned teams (primary first) and their active members. People assigned to
// the client individually (social media manager, designer) but not on the team
// are intentionally left out.
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(session.user.role, "VIEW_CLIENTS")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }
    // Beyond the role, the caller must be assigned to this client (Directors and PMs see all)
    if (!(await canAccessClientData(session.user.id, session.user.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const teamSelect = {
      id: true,
      name: true,
      color: true,
      members: {
        where: { user: { isActive: true } },
        select: { role: true, title: true, user: { select: userSelect } },
        orderBy: { role: "asc" },
      },
    } as const;
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: {
        team: { select: teamSelect },
        extraTeams: { select: { team: { select: teamSelect } }, orderBy: { createdAt: "asc" } },
      },
    });
    if (!client) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const shape = (t: NonNullable<typeof client.team>) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      members: t.members.map((m) => ({ ...m.user, teamRole: m.role, title: m.title })),
    });
    // Primary team first, then the further teams. `team` stays the primary one for older callers.
    const teams = [client.team, ...client.extraTeams.map((e) => e.team)]
      .filter((t): t is NonNullable<typeof client.team> => !!t)
      .map(shape);

    return NextResponse.json({
      success: true,
      data: { team: teams[0] ?? null, teams },
    });
  } catch (error) {
    logger.error("Get client team error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
