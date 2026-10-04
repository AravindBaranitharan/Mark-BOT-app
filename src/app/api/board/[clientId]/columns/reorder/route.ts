import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { requireBoardLead } from "@/lib/board/guard";
import { reorderColumnsSchema } from "@/lib/board/schemas";

type RouteContext = { params: Promise<{ clientId: string }> };

// PUT: set the left-to-right order of the columns (Team Lead and above)
export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const { clientId } = await context.params;
    const access = await requireBoardLead(clientId);
    if ("error" in access) return access.error;

    const parsed = reorderColumnsSchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(400, parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const { columnIds } = parsed.data;

    const existing = await prisma.boardColumn.findMany({
      where: { clientId },
      select: { id: true },
    });
    const existingIds = new Set(existing.map((c) => c.id));
    const sameSet =
      columnIds.length === existingIds.size &&
      new Set(columnIds).size === columnIds.length &&
      columnIds.every((id) => existingIds.has(id));
    if (!sameSet) {
      return apiError(400, "columnIds must list every column exactly once");
    }

    await Promise.all(
      columnIds.map((id, index) =>
        prisma.boardColumn.update({
          where: { id },
          data: { position: index },
        }),
      ),
    );

    return NextResponse.json({ success: true, data: { columnIds } });
  } catch (error) {
    logger.error("Board column reorder error:", error);
    return apiError(500, "Internal server error");
  }
}
