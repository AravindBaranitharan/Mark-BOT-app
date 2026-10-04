import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { requireBoardLead } from "@/lib/board/guard";
import { updateColumnSchema } from "@/lib/board/schemas";
import { serializeColumn } from "@/lib/board/serialize";

type RouteContext = {
  params: Promise<{ clientId: string; columnId: string }>;
};

// PATCH: rename / recolor / mark as "done" lane (Team Lead and above)
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { clientId, columnId } = await context.params;
    const access = await requireBoardLead(clientId);
    if ("error" in access) return access.error;

    const parsed = updateColumnSchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(400, parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const { name, color, isDone } = parsed.data;

    const existing = await prisma.boardColumn.findFirst({
      where: { id: columnId, clientId },
    });
    if (!existing) return apiError(404, "Column not found");

    let column;
    try {
      column = await prisma.boardColumn.update({
        where: { id: columnId },
        data: {
          ...(name !== undefined && { name }),
          ...(color !== undefined && { color }),
          ...(isDone !== undefined && { isDone }),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return apiError(409, `A column named "${name}" already exists`);
      }
      throw error;
    }

    // Keep completedAt in step when the lane flips between done / not done
    if (isDone !== undefined && isDone !== existing.isDone) {
      if (isDone) {
        await prisma.boardTask.updateMany({
          where: { columnId, completedAt: null },
          data: { completedAt: new Date() },
        });
      } else {
        await prisma.boardTask.updateMany({
          where: { columnId },
          data: { completedAt: null },
        });
      }
    }

    await createActivityLog({
      userId: access.caller.userId,
      action: "updated",
      entityType: "board_column",
      entityId: column.id,
      description:
        name !== undefined && name !== existing.name
          ? `Renamed board column "${existing.name}" to "${column.name}"`
          : `Updated board column "${column.name}"`,
      metadata: { clientId },
      oldValues: {
        name: existing.name,
        color: existing.color,
        isDone: existing.isDone,
      },
      newValues: {
        name: column.name,
        color: column.color,
        isDone: column.isDone,
      },
    });

    return NextResponse.json({ success: true, data: serializeColumn(column) });
  } catch (error) {
    logger.error("Board column update error:", error);
    return apiError(500, "Internal server error");
  }
}

// DELETE: remove a column. A column that still holds tasks needs ?moveTo=<columnId>.
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { clientId, columnId } = await context.params;
    const access = await requireBoardLead(clientId);
    if ("error" in access) return access.error;

    const moveTo = new URL(request.url).searchParams.get("moveTo");

    const columns = await prisma.boardColumn.findMany({
      where: { clientId },
      orderBy: { position: "asc" },
    });
    const column = columns.find((c) => c.id === columnId);
    if (!column) return apiError(404, "Column not found");
    if (columns.length <= 1) {
      return apiError(400, "A board needs at least one column");
    }

    const taskCount = await prisma.boardTask.count({ where: { columnId } });

    if (taskCount > 0) {
      const target = columns.find((c) => c.id === moveTo && c.id !== columnId);
      if (!target) {
        return apiError(
          409,
          `This column has ${taskCount} task${taskCount === 1 ? "" : "s"}. Choose a column to move them to.`,
        );
      }

      // Append the moved tasks after whatever the target already holds
      const last = await prisma.boardTask.aggregate({
        where: { columnId: target.id },
        _max: { position: true },
      });
      const moving = await prisma.boardTask.findMany({
        where: { columnId },
        orderBy: { position: "asc" },
        select: { id: true, completedAt: true },
      });
      let nextPosition = (last._max.position ?? -1) + 1;
      await Promise.all(
        moving.map((task) =>
          prisma.boardTask.update({
            where: { id: task.id },
            data: {
              columnId: target.id,
              position: nextPosition++,
              completedAt: target.isDone ? (task.completedAt ?? new Date()) : null,
            },
          }),
        ),
      );
    }

    await prisma.boardColumn.delete({ where: { id: columnId } });

    // Close the gap so positions stay 0..n-1
    const remaining = columns.filter((c) => c.id !== columnId);
    await Promise.all(
      remaining.map((c, index) =>
        c.position === index
          ? Promise.resolve()
          : prisma.boardColumn.update({
              where: { id: c.id },
              data: { position: index },
            }),
      ),
    );

    await createActivityLog({
      userId: access.caller.userId,
      action: "deleted",
      entityType: "board_column",
      entityId: columnId,
      description: `Deleted board column "${column.name}"`,
      metadata: { clientId, movedTasks: taskCount, movedTo: moveTo ?? null },
    });

    return NextResponse.json({ success: true, data: { id: columnId } });
  } catch (error) {
    logger.error("Board column delete error:", error);
    return apiError(500, "Internal server error");
  }
}
