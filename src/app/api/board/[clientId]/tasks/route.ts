import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { checkAssigneeChange } from "@/lib/board/assignment";
import { ensureBoardColumns } from "@/lib/board/defaults";
import { requireBoardAccess } from "@/lib/board/guard";
import { createTaskSchema } from "@/lib/board/schemas";
import { boardTaskInclude, serializeTask } from "@/lib/board/serialize";
import { checkShootsBelongToClient, shootConnect } from "@/lib/board/shoots";
import { checkReelsBelongToClient, reelConnect } from "@/lib/board/reels";
import { checkTopicsBelongToClient, topicConnect } from "@/lib/board/topics";
import { currentWeekStart } from "@/lib/board/weeks";

type RouteContext = { params: Promise<{ clientId: string }> };

// POST: create a task (any staff with access to the board)
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { clientId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;
    const { caller } = access;

    const parsed = createTaskSchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(400, parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const input = parsed.data;

    await ensureBoardColumns(clientId);

    // Destination column: the one asked for, else the first lane
    const column = input.columnId
      ? await prisma.boardColumn.findFirst({
          where: { id: input.columnId, clientId },
        })
      : await prisma.boardColumn.findFirst({
          where: { clientId },
          orderBy: { position: "asc" },
        });
    if (!column) return apiError(400, "Column not found on this board");

    const assigneeId = input.assigneeId ?? null;
    const assigneeError = await checkAssigneeChange(
      caller,
      clientId,
      assigneeId,
      null,
    );
    if (assigneeError) return apiError(403, assigneeError);

    const shootIds = input.shootIds ?? [];
    const shootError = await checkShootsBelongToClient(clientId, shootIds);
    if (shootError) return apiError(400, shootError);

    const reelIds = input.reelIds ?? [];
    const reelError = await checkReelsBelongToClient(clientId, reelIds);
    if (reelError) return apiError(400, reelError);

    const topicIds = input.topicIds ?? [];
    const topicError = await checkTopicsBelongToClient(clientId, topicIds);
    if (topicError) return apiError(400, topicError);

    const last = await prisma.boardTask.aggregate({
      where: { columnId: column.id },
      _max: { position: true },
    });

    const task = await prisma.boardTask.create({
      data: {
        clientId,
        columnId: column.id,
        title: input.title,
        description: input.description || null,
        priority: input.priority ?? "MEDIUM",
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        assigneeId,
        creatorId: caller.userId,
        position: (last._max.position ?? -1) + 1,
        completedAt: column.isDone ? new Date() : null,
        // New tasks always land on the current week's board
        weekStart: currentWeekStart(),
        ...(shootIds.length > 0 && {
          shoots: { connect: shootConnect(shootIds) },
        }),
        ...(reelIds.length > 0 && {
          reels: { connect: reelConnect(reelIds) },
        }),
        ...(topicIds.length > 0 && {
          topics: { connect: topicConnect(topicIds) },
        }),
      },
      include: boardTaskInclude,
    });

    await createActivityLog({
      userId: caller.userId,
      action: "created",
      entityType: "board_task",
      entityId: task.id,
      description: `Created task "${task.title}" in ${column.name}`,
      metadata: { clientId, columnId: column.id, assigneeId },
    });

    return NextResponse.json({ success: true, data: serializeTask(task) });
  } catch (error) {
    logger.error("Board task create error:", error);
    return apiError(500, "Internal server error");
  }
}
