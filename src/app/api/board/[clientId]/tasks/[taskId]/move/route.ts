import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { requireBoardAccess } from "@/lib/board/guard";
import { moveTaskSchema } from "@/lib/board/schemas";
import { boardTaskInclude, serializeTask } from "@/lib/board/serialize";
import { LOCKED_TASK_MESSAGE, isTaskLocked } from "@/lib/board/rollover";
import { currentWeekStart } from "@/lib/board/weeks";
import { syncReelFromTaskMove } from "@/lib/board/status-sync-server";
import { hasPermission } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{ clientId: string; taskId: string }>;
};

// POST: move a task to a slot in any column of the board.
// Any staff with access can move any task: updating status is the day-to-day
// action on this board, so it is not limited to the assignee.
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { clientId, taskId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;
    const { caller } = access;

    const parsed = moveTaskSchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(400, parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const { columnId, index } = parsed.data;

    const [task, destination] = await Promise.all([
      prisma.boardTask.findFirst({
        where: { id: taskId, clientId },
        include: { column: { select: { isDone: true } } },
      }),
      prisma.boardColumn.findFirst({ where: { id: columnId, clientId } }),
    ]);
    if (!task) return apiError(404, "Task not found");
    if (isTaskLocked(task)) return apiError(409, LOCKED_TASK_MESSAGE);
    if (!destination) return apiError(400, "Column not found on this board");

    const sourceColumnId = task.columnId;

    // New order of the destination column with the task slotted in
    const destRows = await prisma.boardTask.findMany({
      where: { columnId },
      orderBy: { position: "asc" },
      select: { id: true },
    });
    const destIds = destRows.map((r) => r.id).filter((id) => id !== taskId);
    destIds.splice(Math.min(index, destIds.length), 0, taskId);

    // Source column order without the moved task (only when it changes column)
    const sourceIds =
      sourceColumnId !== columnId
        ? (
            await prisma.boardTask.findMany({
              where: { columnId: sourceColumnId, id: { not: taskId } },
              orderBy: { position: "asc" },
              select: { id: true },
            })
          ).map((r) => r.id)
        : [];

    // One atomic batch: the moved task (new column, stamp/clear completedAt
    // for "done" lanes) plus the renumbering of both columns, so two people
    // dragging at once can never leave a half-applied order behind.
    await prisma.$transaction([
      prisma.boardTask.update({
        where: { id: taskId },
        data: {
          columnId,
          completedAt: destination.isDone
            ? (task.completedAt ?? new Date())
            : null,
          // An open task that was never rolled forward joins the current week
          weekStart: currentWeekStart(),
        },
      }),
      ...destIds.map((id, position) =>
        prisma.boardTask.update({ where: { id }, data: { position } }),
      ),
      ...sourceIds.map((id, position) =>
        prisma.boardTask.update({ where: { id }, data: { position } }),
      ),
    ]);

    if (sourceColumnId !== columnId) {
      const source = await prisma.boardColumn.findUnique({
        where: { id: sourceColumnId },
        select: { name: true },
      });
      await createActivityLog({
        userId: caller.userId,
        action: "updated",
        entityType: "board_task",
        entityId: taskId,
        description: `Moved task "${task.title}" from ${source?.name ?? "a column"} to ${destination.name}`,
        metadata: { clientId, fromColumnId: sourceColumnId, toColumnId: columnId },
      });
    }

    // An auto "Edit: ..." task finished or reopened: move its reel to match.
    // Moving a card is open to every board member, but changing the reel's
    // status is not, so only someone who may update reels or the editor who owns
    // the card (finishing their own edit is the intended flow) drives the reel.
    // Best-effort and never throws, so it can not fail the move itself.
    const mayDriveReel =
      hasPermission(caller.role, "UPDATE_REEL") ||
      task.assigneeId === caller.userId;
    if (
      task.autoKey &&
      mayDriveReel &&
      task.column.isDone !== destination.isDone
    ) {
      await syncReelFromTaskMove({
        autoKey: task.autoKey,
        clientId,
        wasDone: task.column.isDone,
        nowDone: destination.isDone,
        userId: caller.userId,
      });
    }

    const updated = await prisma.boardTask.findFirst({
      where: { id: taskId },
      include: boardTaskInclude,
    });

    return NextResponse.json({
      success: true,
      data: updated ? serializeTask(updated) : null,
    });
  } catch (error) {
    logger.error("Board task move error:", error);
    return apiError(500, "Internal server error");
  }
}
