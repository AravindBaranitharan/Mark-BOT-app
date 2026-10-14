import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { listAssignableUsers } from "@/lib/board/access";
import { ensureBoardColumns } from "@/lib/board/defaults";
import { requireBoardAccess } from "@/lib/board/guard";
import {
  boardReelSelect,
  boardTopicSelect,
  boardShootSelect,
  boardTaskInclude,
  serializeReel,
  serializeTopic,
  serializeColumn,
  serializeShoot,
  serializeTask,
  toBoardUser,
} from "@/lib/board/serialize";
import { taggableShootWhere } from "@/lib/board/shoots";
import { rollOverOpenTasks } from "@/lib/board/rollover";
import {
  currentWeekStart,
  parseWeekKey,
  weekEnd,
  weekKey,
} from "@/lib/board/weeks";
import type { BoardDTO } from "@/lib/board/types";

type RouteContext = { params: Promise<{ clientId: string }> };

// GET: the whole board for one client (columns, tasks, assignable staff)
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { clientId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;
    const { caller } = access;

    await ensureBoardColumns(clientId);

    // Weeks: unfinished tasks from earlier weeks move into the current week
    // first, so the current board is always complete. ?week=YYYY-MM-DD shows a
    // past week (read-only); ?taskId= opens the week a task sits in (used by
    // deep links such as mention notifications). Future weeks are not shown.
    await rollOverOpenTasks(clientId);
    const thisWeek = currentWeekStart();
    const searchParams = new URL(request.url).searchParams;
    let viewedWeek = parseWeekKey(searchParams.get("week"));
    const taskHint = searchParams.get("taskId");
    if (!viewedWeek && taskHint) {
      const hinted = await prisma.boardTask.findFirst({
        where: { id: taskHint, clientId },
        select: { weekStart: true },
      });
      if (hinted) viewedWeek = hinted.weekStart;
    }
    if (!viewedWeek || viewedWeek.getTime() > thisWeek.getTime()) {
      viewedWeek = thisWeek;
    }
    const isCurrent = viewedWeek.getTime() === thisWeek.getTime();

    const [client, columns, tasks, assignable, shootOptions, reelRows, topicRows, pastWeekRows] =
      await Promise.all([
      prisma.client.findUnique({
        where: { id: clientId },
        select: { id: true, name: true, company: true },
      }),
      prisma.boardColumn.findMany({
        where: { clientId },
        orderBy: { position: "asc" },
      }),
      prisma.boardTask.findMany({
        where: { clientId, weekStart: viewedWeek },
        orderBy: { position: "asc" },
        include: boardTaskInclude,
      }),
      listAssignableUsers(clientId),
      prisma.shoot.findMany({
        // Scheduled (not yet passed), completed and postponed only
        where: { clientId, ...taggableShootWhere() },
        orderBy: { date: "desc" },
        take: 100,
        select: boardShootSelect,
      }),
      prisma.reel.findMany({
        where: { clientId },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: boardReelSelect,
      }),
      prisma.clientTopic.findMany({
        where: { clientId },
        orderBy: [{ month: "desc" }, { name: "asc" }],
        take: 100,
        select: boardTopicSelect,
      }),
      prisma.boardTask.groupBy({
        by: ["weekStart"],
        where: { clientId, weekStart: { lt: thisWeek } },
        _count: { _all: true },
        orderBy: { weekStart: "desc" },
        take: 26,
      }),
    ]);

    if (!client) return apiError(404, "Client board not found");

    const tasksByColumn = new Map<string, ReturnType<typeof serializeTask>[]>();
    for (const task of tasks) {
      const list = tasksByColumn.get(task.columnId) ?? [];
      list.push(serializeTask(task));
      tasksByColumn.set(task.columnId, list);
    }

    const data: BoardDTO = {
      client,
      columns: columns.map((c) =>
        serializeColumn(c, tasksByColumn.get(c.id) ?? []),
      ),
      assignableUsers: assignable.map(toBoardUser),
      shootOptions: shootOptions.map(serializeShoot),
      reelOptions: reelRows.map(serializeReel),
      topicOptions: topicRows.map(serializeTopic),
      week: {
        start: weekKey(viewedWeek),
        end: weekKey(weekEnd(viewedWeek)),
        isCurrent,
      },
      pastWeeks: pastWeekRows.map((row) => ({
        start: weekKey(row.weekStart),
        taskCount: row._count._all,
      })),
      permissions: {
        readOnly: !isCurrent,
        // Past weeks are view-only, so no column changes or reassigning there
        canManageColumns: caller.isLead && isCurrent,
        canReassign: caller.isLead && isCurrent,
      },
      currentUserId: caller.userId,
    };

    return NextResponse.json({ success: true, data });
  } catch (error) {
    logger.error("Board fetch error:", error);
    return apiError(500, "Internal server error");
  }
}
