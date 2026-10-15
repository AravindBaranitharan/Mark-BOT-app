import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { canAccessClientData } from "@/lib/board/access";

type RouteContext = { params: Promise<{ id: string }> };

const userSelect = { id: true, name: true, email: true, avatar: true } as const;

// GET - the client's assigned team and its active members. People assigned to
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

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: {
        team: {
          select: {
            id: true,
            name: true,
            color: true,
            members: {
              where: { user: { isActive: true } },
              select: { role: true, title: true, user: { select: userSelect } },
              orderBy: { role: "asc" },
            },
          },
        },
      },
    });
    if (!client) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        team: client.team && {
          id: client.team.id,
          name: client.team.name,
          color: client.team.color,
          members: client.team.members.map((m) => ({
            ...m.user,
            teamRole: m.role,
            title: m.title,
          })),
        },
      },
    });
  } catch (error) {
    logger.error("Get client team error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
