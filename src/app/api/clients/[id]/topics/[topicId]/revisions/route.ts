import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getTenantContext } from "@/lib/auth/tenant";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { canAccessClientData } from "@/lib/board/access";
import { REVISION_KINDS } from "@/lib/topic-revisions/shared";

type RouteContext = { params: Promise<{ id: string; topicId: string }> };

// GET - a topic's revision history, newest first. Optional ?kind=script|topic.
// Same access rules as reading the topic itself.
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId, topicId } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(ctx.role, "VIEW_CLIENTS")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }
    if (!(await canAccessClientData(ctx.userId, ctx.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const kind = new URL(request.url).searchParams.get("kind");
    if (kind && !(REVISION_KINDS as readonly string[]).includes(kind)) {
      return NextResponse.json({ success: false, error: "Invalid kind" }, { status: 400 });
    }

    const topic = await prisma.clientTopic.findFirst({
      where: { id: topicId, clientId },
      select: { id: true },
    });
    if (!topic) {
      return NextResponse.json({ success: false, error: "Topic not found" }, { status: 404 });
    }

    const revisions = await prisma.clientTopicRevision.findMany({
      where: { topicId, ...(kind ? { kind } : {}) },
      orderBy: [{ createdAt: "desc" }, { version: "desc" }],
      take: 200,
    });

    // changedById has no relation, so look the editors up in one go
    const editorIds = [...new Set(revisions.map((r) => r.changedById).filter((v): v is string => !!v))];
    const editors = editorIds.length
      ? await prisma.user.findMany({
          where: { id: { in: editorIds } },
          select: { id: true, name: true, email: true },
        })
      : [];
    const editorById = new Map(editors.map((u) => [u.id, u]));

    return NextResponse.json({
      success: true,
      data: revisions.map((r) => ({
        id: r.id,
        kind: r.kind,
        version: r.version,
        content: r.content,
        status: r.status,
        note: r.note,
        createdAt: r.createdAt,
        changedBy: r.changedById ? (editorById.get(r.changedById) ?? null) : null,
      })),
    });
  } catch (error) {
    logger.error("Get topic revisions error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
