import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { checkAssigneeChange } from "@/lib/board/assignment";
import { requireBoardAccess } from "@/lib/board/guard";
import { updateTaskSchema } from "@/lib/board/schemas";
import { boardTaskInclude, serializeTask } from "@/lib/board/serialize";
import { checkShootsBelongToClient, shootConnect } from "@/lib/board/shoots";
import { checkReelsBelongToClient, reelConnect } from "@/lib/board/reels";
import { checkTopicsBelongToClient, topicConnect } from "@/lib/board/topics";
import { LOCKED_TASK_MESSAGE, isTaskLocked } from "@/lib/board/rollover";

type RouteContext = {
  params: Promise<{ clientId: string; taskId: string }>;
};

// PATCH: edit a task's details (any staff with access to the board)
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { clientId, taskId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;
    const { caller } = access;

    const parsed = updateTaskSchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(400, parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const input = parsed.data;

    const existing = await prisma.boardTask.findFirst({
      where: { id: taskId, clientId },
      include: {
        shoots: { select: { id: true } },
        column: { select: { isDone: true } },
      },
    });
    if (!existing) return apiError(404, "Task not found");
    if (isTaskLocked(existing)) return apiError(409, LOCKED_TASK_MESSAGE);

    if (input.assigneeId !== undefined) {
      const assigneeError = await checkAssigneeChange(
        caller,
        clientId,
        input.assigneeId,
        existing.assigneeId,
      );
      if (assigneeError) return apiError(403, assigneeError);
    }

    if (input.shootIds !== undefined) {
      const shootError = await checkShootsBelongToClient(
        clientId,
        input.shootIds,
        existing.shoots.map((s) => s.id),
      );
      if (shootError) return apiError(400, shootError);
    }

    if (input.reelIds !== undefined) {
      const reelError = await checkReelsBelongToClient(clientId, input.reelIds);
      if (reelError) return apiError(400, reelError);
    }

    if (input.topicIds !== undefined) {
      const topicError = await checkTopicsBelongToClient(clientId, input.topicIds);
      if (topicError) return apiError(400, topicError);
    }

    const task = await prisma.boardTask.update({
      where: { id: taskId },
      data: {
        ...(input.reelIds !== undefined && {
          reels: { set: reelConnect(input.reelIds) },
        }),
        ...(input.topicIds !== undefined && {
          topics: { set: topicConnect(input.topicIds) },
        }),
        ...(input.shootIds !== undefined && {
          // `set` replaces the whole tag list; [] clears it
          shoots: { set: shootConnect(input.shootIds) },
        }),
        ...(input.title !== undefined && { title: input.title }),
        ...(input.description !== undefined && {
          description: input.description || null,
        }),
        ...(input.priority !== undefined && { priority: input.priority }),
        ...(input.dueDate !== undefined && {
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
        }),
        ...(input.assigneeId !== undefined && {
          assigneeId: input.assigneeId,
        }),
      },
      include: boardTaskInclude,
    });

    const reassigned =
      input.assigneeId !== undefined && input.assigneeId !== existing.assigneeId;
    await createActivityLog({
      userId: caller.userId,
      action: "updated",
      entityType: "board_task",
      entityId: task.id,
      description: reassigned
        ? `Reassigned task "${task.title}"`
        : `Updated task "${task.title}"`,
      metadata: { clientId },
      oldValues: {
        title: existing.title,
        priority: existing.priority,
        assigneeId: existing.assigneeId,
      },
      newValues: {
        title: task.title,
        priority: task.priority,
        assigneeId: task.assigneeId,
      },
    });

    return NextResponse.json({ success: true, data: serializeTask(task) });
  } catch (error) {
    logger.error("Board task update error:", error);
    return apiError(500, "Internal server error");
  }
}

// DELETE: Team Leads and above, or the person who created the task
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { clientId, taskId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;
    const { caller } = access;

    const existing = await prisma.boardTask.findFirst({
      where: { id: taskId, clientId },
      include: { column: { select: { isDone: true } } },
    });
    if (!existing) return apiError(404, "Task not found");
    if (isTaskLocked(existing)) return apiError(409, LOCKED_TASK_MESSAGE);

    if (!caller.isLead && existing.creatorId !== caller.userId) {
      return apiError(403, "Only the creator or a Team Lead can delete a task");
    }

    await prisma.boardTask.delete({ where: { id: taskId } });

    // Close the gap so positions stay 0..n-1
    const siblings = await prisma.boardTask.findMany({
      where: { columnId: existing.columnId },
      orderBy: { position: "asc" },
      select: { id: true, position: true },
    });
    await Promise.all(
      siblings.map((t, index) =>
        t.position === index
          ? Promise.resolve()
          : prisma.boardTask.update({
              where: { id: t.id },
              data: { position: index },
            }),
      ),
    );

    await createActivityLog({
      userId: caller.userId,
      action: "deleted",
      entityType: "board_task",
      entityId: taskId,
      description: `Deleted task "${existing.title}"`,
      metadata: { clientId },
    });

    return NextResponse.json({ success: true, data: { id: taskId } });
  } catch (error) {
    logger.error("Board task delete error:", error);
    return apiError(500, "Internal server error");
  }
}
