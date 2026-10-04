import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { requireBoardLead } from "@/lib/board/guard";
import { createColumnSchema } from "@/lib/board/schemas";
import { ensureBoardColumns } from "@/lib/board/defaults";
import { serializeColumn } from "@/lib/board/serialize";

type RouteContext = { params: Promise<{ clientId: string }> };

// POST: add a status column (Team Lead and above)
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { clientId } = await context.params;
    const access = await requireBoardLead(clientId);
    if ("error" in access) return access.error;

    const parsed = createColumnSchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(400, parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const { name, color, isDone } = parsed.data;

    // Make sure the defaults exist first so the new column lands after them
    await ensureBoardColumns(clientId);

    const last = await prisma.boardColumn.aggregate({
      where: { clientId },
      _max: { position: true },
    });

    let column;
    try {
      column = await prisma.boardColumn.create({
        data: {
          clientId,
          name,
          color: color ?? null,
          isDone: isDone ?? false,
          position: (last._max.position ?? -1) + 1,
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

    await createActivityLog({
      userId: access.caller.userId,
      action: "created",
      entityType: "board_column",
      entityId: column.id,
      description: `Added board column "${column.name}"`,
      metadata: { clientId },
    });

    return NextResponse.json({
      success: true,
      data: serializeColumn(column),
    });
  } catch (error) {
    logger.error("Board column create error:", error);
    return apiError(500, "Internal server error");
  }
}
