import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { listAssignableUsers } from "@/lib/board/access";
import { ensureBoardColumns } from "@/lib/board/defaults";
import { requireBoardAccess } from "@/lib/board/guard";
import {
  boardShootSelect,
  boardTaskInclude,
  serializeColumn,
  serializeShoot,
  serializeTask,
  toBoardUser,
} from "@/lib/board/serialize";
import { taggableShootWhere } from "@/lib/board/shoots";
import type { BoardDTO } from "@/lib/board/types";

type RouteContext = { params: Promise<{ clientId: string }> };

// GET: the whole board for one client (columns, tasks, assignable staff)
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { clientId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;
    const { caller } = access;

    await ensureBoardColumns(clientId);

    const [client, columns, tasks, assignable, shootOptions] = await Promise.all([
      prisma.client.findUnique({
        where: { id: clientId },
        select: { id: true, name: true, company: true },
      }),
      prisma.boardColumn.findMany({
        where: { clientId },
        orderBy: { position: "asc" },
      }),
      prisma.boardTask.findMany({
        where: { clientId },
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
      permissions: {
        canManageColumns: caller.isLead,
        canReassign: caller.isLead,
      },
      currentUserId: caller.userId,
    };

    return NextResponse.json({ success: true, data });
  } catch (error) {
    logger.error("Board fetch error:", error);
    return apiError(500, "Internal server error");
  }
}
