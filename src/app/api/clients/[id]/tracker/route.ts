import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import { hasPermission } from "@/lib/rbac/guard";
import { canAccessClientData } from "@/lib/board/access";
import { MONTH_REGEX } from "@/lib/client-topics/constants";
import { LIVE_VIDEOS_BEFORE_SHOOT_PROMPT } from "@/lib/notifications/live-video-milestone";
import { liveCountsByClient, reelsInMonthWhere } from "@/lib/tracker/month-reels";
import { buildTracker } from "@/lib/tracker/progress";
import { shootPromptThreshold } from "@/lib/clients/monthly-target";

type RouteContext = { params: Promise<{ id: string }> };

const currentMonthKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

// GET - rolled-up monthly progress for one client: target vs live, reel stages, per-topic rows
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(ctx.role, "VIEW_CLIENTS")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const month = new URL(request.url).searchParams.get("month") || currentMonthKey();
    if (!MONTH_REGEX.test(month)) {
      return NextResponse.json({ success: false, error: "Month must be YYYY-MM" }, { status: 400 });
    }

    // Beyond the role, the caller must be assigned to this client (Directors and PMs see all)
    if (!(await canAccessClientData(ctx.userId, ctx.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const [client, topics, reels, liveCounts, counter] = await Promise.all([
      prisma.client.findUnique({
        where: { id: clientId },
        select: { id: true, name: true, monthlyVideoTarget: true },
      }),
      prisma.clientTopic.findMany({
        where: { clientId, month },
        orderBy: { createdAt: "asc" },
        take: 1000,
        select: { id: true, name: true, status: true, scriptStatus: true, script: true },
      }),
      prisma.reel.findMany({
        where: { clientId, ...reelsInMonthWhere(month) },
        take: 5000,
        select: {
          id: true,
          clientTopicId: true,
          videoStatus: true,
          completedDate: true,
          deliveredDate: true,
          videoEditor: true,
          videoEditorUser: { select: { name: true } },
          videoAsset: { select: { createdAt: true } },
          qcReviews: {
            select: {
              id: true,
              reviewerId: true,
              reviewerFunction: true,
              decision: true,
              createdAt: true,
            },
          },
        },
      }),
      liveCountsByClient([clientId], month),
      prisma.clientPostingMonthCounter.findUnique({
        where: { clientId_videoMonth: { clientId, videoMonth: month } },
        select: { shootPromptSentAt: true },
      }),
    ]);

    if (!client) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const tracker = buildTracker({
      month,
      target: client.monthlyVideoTarget,
      // Script text stays out of the response; only whether one exists is needed
      topics: topics.map(({ script, ...t }) => ({ ...t, hasScript: !!script?.trim() })),
      reels: reels.map((r) => ({
        id: r.id,
        clientTopicId: r.clientTopicId,
        videoStatus: r.videoStatus,
        completedDate: r.completedDate,
        deliveredDate: r.deliveredDate,
        editorName: r.videoEditorUser?.name || r.videoEditor || null,
        videoUploadedAt: r.videoAsset?.createdAt ?? null,
        qcReviews: r.qcReviews,
      })),
      liveCount: liveCounts.get(clientId) ?? 0,
      shootPromptThreshold: shootPromptThreshold(
        LIVE_VIDEOS_BEFORE_SHOOT_PROMPT,
        client.monthlyVideoTarget,
      ),
      shootPromptSentAt: counter?.shootPromptSentAt ?? null,
    });

    return NextResponse.json({
      success: true,
      data: { client: { id: client.id, name: client.name }, ...tracker },
    });
  } catch (error) {
    logger.error("Get client tracker error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
