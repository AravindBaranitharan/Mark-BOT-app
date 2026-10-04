import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { requireBoardAccess } from "@/lib/board/guard";
import { commentBodySchema } from "@/lib/board/schemas";
import { boardCommentInclude, serializeComment } from "@/lib/board/serialize";
import {
  notifyMentionedUsers,
  sanitizeCommentMentions,
} from "@/lib/board/mentions-server";

type RouteContext = {
  params: Promise<{ clientId: string; taskId: string }>;
};

// Plenty for a task thread; keeps the payload bounded
const MAX_COMMENTS = 200;

// GET: the task's comments, oldest first (any staff with access to the board)
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { clientId, taskId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;

    const task = await prisma.boardTask.findFirst({
      where: { id: taskId, clientId },
      select: { id: true },
    });
    if (!task) return apiError(404, "Task not found");

    const comments = await prisma.boardTaskComment.findMany({
      where: { taskId },
      orderBy: { createdAt: "asc" },
      take: MAX_COMMENTS,
      include: boardCommentInclude,
    });

    return NextResponse.json({
      success: true,
      data: comments.map(serializeComment),
    });
  } catch (error) {
    logger.error("Board comments fetch error:", error);
    return apiError(500, "Internal server error");
  }
}

// POST: add a comment (any staff with access to the board)
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { clientId, taskId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;

    const parsed = commentBodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(400, parsed.error.issues[0]?.message ?? "Invalid input");
    }

    const task = await prisma.boardTask.findFirst({
      where: { id: taskId, clientId },
      select: { id: true, title: true },
    });
    if (!task) return apiError(404, "Task not found");

    // Mentions of people who aren't on this board become plain text
    const { body, mentionedIds } = await sanitizeCommentMentions(
      clientId,
      parsed.data.body,
    );

    const comment = await prisma.boardTaskComment.create({
      data: {
        taskId,
        authorId: access.caller.userId,
        body,
      },
      include: boardCommentInclude,
    });

    await notifyMentionedUsers({
      clientId,
      taskId,
      taskTitle: task.title,
      authorId: access.caller.userId,
      authorName: comment.author?.name || comment.author?.email || "Someone",
      body,
      mentionedIds,
    });

    return NextResponse.json({ success: true, data: serializeComment(comment) });
  } catch (error) {
    logger.error("Board comment create error:", error);
    return apiError(500, "Internal server error");
  }
}
