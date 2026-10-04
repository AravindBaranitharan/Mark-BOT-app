import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { requireBoardAccess } from "@/lib/board/guard";
import { commentBodySchema } from "@/lib/board/schemas";
import { boardCommentInclude, serializeComment } from "@/lib/board/serialize";
import { parseMentionIds } from "@/lib/board/mentions";
import {
  notifyMentionedUsers,
  sanitizeCommentMentions,
} from "@/lib/board/mentions-server";

type RouteContext = {
  params: Promise<{ clientId: string; taskId: string; commentId: string }>;
};

// PATCH: edit a comment. Only its author can change what they wrote.
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { clientId, taskId, commentId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;
    const { caller } = access;

    const parsed = commentBodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(400, parsed.error.issues[0]?.message ?? "Invalid input");
    }

    // Join through the task so a comment id from another client's board 404s
    const existing = await prisma.boardTaskComment.findFirst({
      where: { id: commentId, taskId, task: { clientId } },
      include: { task: { select: { title: true } } },
    });
    if (!existing) return apiError(404, "Comment not found");

    if (existing.authorId !== caller.userId) {
      return apiError(403, "You can only edit your own comments");
    }

    const { body, mentionedIds } = await sanitizeCommentMentions(
      clientId,
      parsed.data.body,
    );

    const comment = await prisma.boardTaskComment.update({
      where: { id: commentId },
      data: { body },
      include: boardCommentInclude,
    });

    // Only people added by this edit get a notification
    await notifyMentionedUsers({
      clientId,
      taskId,
      taskTitle: existing.task.title,
      authorId: caller.userId,
      authorName: comment.author?.name || comment.author?.email || "Someone",
      body,
      mentionedIds,
      alreadyMentionedIds: parseMentionIds(existing.body),
    });

    return NextResponse.json({ success: true, data: serializeComment(comment) });
  } catch (error) {
    logger.error("Board comment update error:", error);
    return apiError(500, "Internal server error");
  }
}

// DELETE: the author, or Team Leads and above (moderation)
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { clientId, taskId, commentId } = await context.params;
    const access = await requireBoardAccess(clientId);
    if ("error" in access) return access.error;
    const { caller } = access;

    const existing = await prisma.boardTaskComment.findFirst({
      where: { id: commentId, taskId, task: { clientId } },
    });
    if (!existing) return apiError(404, "Comment not found");

    if (!caller.isLead && existing.authorId !== caller.userId) {
      return apiError(
        403,
        "Only the author or a Team Lead can delete a comment",
      );
    }

    await prisma.boardTaskComment.delete({ where: { id: commentId } });

    return NextResponse.json({ success: true, data: { id: commentId } });
  } catch (error) {
    logger.error("Board comment delete error:", error);
    return apiError(500, "Internal server error");
  }
}
