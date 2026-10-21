import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import { MONTH_REGEX } from "@/lib/client-topics/constants";
import { resolveWorkFunctions } from "@/lib/work-roles/resolve";
import { EDITOR_QUEUE_STATUSES, holdsEditorFunction } from "@/lib/reel-editor/rules";
import type { TrackerReelInput } from "@/lib/tracker/progress";
import { onTeamWhere } from "@/lib/clients/team-scope";
import { liveCountsByClient, reelsInMonthWhere } from "@/lib/tracker/month-reels";
import {
  buildClientRow,
  buildEditorWorkload,
  clientsBelowPace,
  dashboardScopeForRole,
  istMonthKey,
  monthPace,
  sortClientRows,
} from "@/lib/content-dashboard";

const MAX_CLIENTS = 500;
const MAX_ROWS = 10000;

// GET - cross-client content progress and editor workload for PMs, Directors and team managers.
// Query: ?month=YYYY-MM (defaults to the current month in India time).
export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const scope = ctx.isSuperAdmin ? null : dashboardScopeForRole(ctx.role);
    if (!scope) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const now = new Date();
    const month = new URL(request.url).searchParams.get("month") || istMonthKey(now);
    if (!MONTH_REGEX.test(month)) {
      return NextResponse.json({ success: false, error: "Month must be YYYY-MM" }, { status: 400 });
    }
    const pace = monthPace(month, now);

    // Directors and PMs see every open client; a team manager only their teams' clients.
    // (Prisma scopes every query to the caller's organization.)
    const clientWhere: Prisma.ClientWhereInput = {
      isActive: true,
      isClosed: false,
      ...(scope === "own_teams"
        ? onTeamWhere({ userId: ctx.userId })
        : {}),
    };
    const clients = await prisma.client.findMany({
      where: clientWhere,
      orderBy: { name: "asc" },
      take: MAX_CLIENTS,
      select: {
        id: true,
        name: true,
        monthlyVideoTarget: true,
        team: { select: { id: true, name: true } },
      },
    });
    const clientIds = clients.map((c) => c.id);
    const clientNames = new Map(clients.map((c) => [c.id, c.name]));

    const [monthReels, liveByClient, topicGroups, queueReels, openTasks, staff] = await Promise.all([
      prisma.reel.findMany({
        where: { clientId: { in: clientIds }, ...reelsInMonthWhere(month) },
        take: MAX_ROWS,
        select: {
          id: true,
          clientId: true,
          clientTopicId: true,
          videoStatus: true,
          completedDate: true,
          deliveredDate: true,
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
      liveCountsByClient(clientIds, month),
      prisma.clientTopic.groupBy({
        by: ["clientId", "status"],
        where: { clientId: { in: clientIds }, month },
        _count: { _all: true },
      }),
      // The editors' current plate is not tied to a month
      prisma.reel.findMany({
        where: { clientId: { in: clientIds }, videoStatus: { in: [...EDITOR_QUEUE_STATUSES] } },
        take: MAX_ROWS,
        select: {
          id: true,
          clientId: true,
          videoEditorId: true,
          videoStatus: true,
          createdAt: true,
          topics: true,
          clientTopic: { select: { name: true } },
          topic: { select: { name: true } },
        },
      }),
      prisma.boardTask.findMany({
        where: { clientId: { in: clientIds }, assigneeId: { not: null }, column: { isDone: false } },
        take: MAX_ROWS,
        select: {
          id: true,
          assigneeId: true,
          autoKey: true,
          dueDate: true,
          createdAt: true,
          title: true,
          clientId: true,
        },
      }),
      prisma.user.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          email: true,
          position: true,
          teamMemberships: { select: { title: true } },
        },
      }),
    ]);

    // ---- (a) per-client progress, (c) clients below pace ----
    const reelsByClient = new Map<string, TrackerReelInput[]>();
    for (const r of monthReels) {
      if (!r.clientId) continue;
      const list = reelsByClient.get(r.clientId) ?? [];
      list.push({
        id: r.id,
        clientTopicId: r.clientTopicId,
        videoStatus: r.videoStatus,
        completedDate: r.completedDate,
        deliveredDate: r.deliveredDate,
        videoUploadedAt: r.videoAsset?.createdAt ?? null,
        qcReviews: r.qcReviews,
      });
      reelsByClient.set(r.clientId, list);
    }
    const topicsByClient = new Map<string, Record<string, number>>();
    for (const g of topicGroups) {
      const counts = topicsByClient.get(g.clientId) ?? {};
      counts[g.status] = g._count._all;
      topicsByClient.set(g.clientId, counts);
    }
    const rows = sortClientRows(
      clients.map((c) =>
        buildClientRow({
          month,
          pace,
          client: {
            id: c.id,
            name: c.name,
            teamId: c.team?.id ?? null,
            teamName: c.team?.name ?? null,
            monthlyVideoTarget: c.monthlyVideoTarget,
          },
          reels: reelsByClient.get(c.id) ?? [],
          liveCount: liveByClient.get(c.id) ?? 0,
          topicStatusCounts: topicsByClient.get(c.id),
        }),
      ),
    );
    const belowPace = clientsBelowPace(rows);

    // ---- (b) editor workload ----
    // Editors: anyone assigned a reel on the plate, plus anyone holding an editor work function
    const assignedEditorIds = new Set(queueReels.map((r) => r.videoEditorId).filter(Boolean) as string[]);
    const editors = staff
      .filter(
        (u) =>
          assignedEditorIds.has(u.id) ||
          holdsEditorFunction(resolveWorkFunctions(u.teamMemberships, u.position)),
      )
      .map((u) => ({ id: u.id, name: u.name?.trim() || u.email.split("@")[0] }));

    const workload = buildEditorWorkload({
      editors,
      reels: queueReels.map((r) => ({
        id: r.id,
        videoEditorId: r.videoEditorId,
        videoStatus: r.videoStatus,
        createdAt: r.createdAt,
        clientId: r.clientId,
        clientName: r.clientId ? clientNames.get(r.clientId) : null,
        label: r.clientTopic?.name || r.topic?.name || r.topics,
      })),
      tasks: openTasks.map((t) => ({
        ...t,
        clientName: clientNames.get(t.clientId) ?? null,
      })),
      now,
    });

    return NextResponse.json({
      success: true,
      data: {
        month,
        pace,
        scope,
        generatedAt: now.toISOString(),
        totals: {
          clients: rows.length,
          target: rows.reduce((s, r) => s + r.target, 0),
          live: rows.reduce((s, r) => s + r.live, 0),
          belowPace: belowPace.length,
        },
        clients: rows,
        belowPace,
        editors: workload.editors,
        unassignedReels: workload.unassignedReels,
      },
    });
  } catch (error) {
    logger.error("Content dashboard error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
