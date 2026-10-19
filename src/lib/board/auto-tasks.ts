import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { notifyUsers } from "@/lib/notifications/notify";
import { DEFAULT_BOARD_COLUMNS } from "@/lib/board/defaults";
import {
  editAutoKey,
  editTaskTitle,
  isReelEditingFinished,
  pickTodoColumn,
} from "@/lib/board/auto-task-rules";
import { currentWeekStart } from "@/lib/board/weeks";

export type EnsureEditTaskResult = {
  created: boolean;
  taskId?: string;
  reason?: string;
};

/**
 * Make sure a reel has exactly one "Edit: ..." card on its client's Tasks board.
 *
 * - Creates it in the client's "To Do" lane, in the current week, tagged with
 *   the reel and its topic, assigned to the reel's video editor (unassigned
 *   when none is set yet).
 * - Idempotent: the card carries autoKey `edit:<reelId>` (unique per client),
 *   so calling this again, or two calls racing, never makes a second card.
 * - When the card already exists it only follows the editor: assigneeId is
 *   updated to the reel's current editor, unless the card is already finished.
 * - Never throws: it runs after the caller's real write succeeded, so every
 *   failure is logged and returned as `reason`.
 *
 * Tenancy: reads and writes go through the tenant-aware client. Inside a
 * request they are scoped to the caller's organization; with no session
 * (background jobs) they are unscoped, so rows carry the reel's own
 * organizationId explicitly.
 */
export async function ensureEditTaskForReel(
  reelId: string,
  options: { actorId?: string } = {},
): Promise<EnsureEditTaskResult> {
  try {
    const reel = await prisma.reel.findUnique({
      where: { id: reelId },
      select: {
        id: true,
        topics: true,
        clientId: true,
        organizationId: true,
        videoEditorId: true,
        videoStatus: true,
        client: { select: { name: true, organizationId: true } },
        clientTopic: { select: { id: true, name: true } },
        topic: { select: { name: true } },
      },
    });
    if (!reel) return { created: false, reason: "reel_not_found" };
    if (!reel.client) return { created: false, reason: "client_not_found" };

    const autoKey = editAutoKey(reel.id);
    const existing = await findExisting(reel.clientId, autoKey);
    if (existing) return await syncAssignee(existing, reel, options.actorId);

    // Editing is already over (in QC, stashed, completed, out): no open card
    if (isReelEditingFinished(reel)) {
      return { created: false, reason: "editing_over" };
    }

    // The assignee must still exist; a stale id would fail the insert
    let assigneeId: string | null = reel.videoEditorId ?? null;
    if (assigneeId) {
      const editor = await prisma.user.findUnique({
        where: { id: assigneeId },
        select: { id: true },
      });
      if (!editor) assigneeId = null;
    }

    const organizationId =
      reel.organizationId ?? reel.client.organizationId ?? undefined;

    const column = await ensureTodoColumn(reel.clientId, organizationId);
    if (!column) return { created: false, reason: "no_column" };

    const last = await prisma.boardTask.aggregate({
      where: { columnId: column.id },
      _max: { position: true },
    });

    let task: { id: string; title: string };
    try {
      task = await prisma.boardTask.create({
        data: {
          clientId: reel.clientId,
          columnId: column.id,
          title: editTaskTitle({
            clientTopicName: reel.clientTopic?.name,
            topicName: reel.topic?.name,
            reelTitle: reel.topics,
            clientName: reel.client.name,
          }),
          priority: "MEDIUM",
          assigneeId,
          creatorId: null,
          position: (last._max.position ?? -1) + 1,
          weekStart: currentWeekStart(),
          autoKey,
          ...(organizationId && { organizationId }),
          reels: { connect: [{ id: reel.id }] },
          ...(reel.clientTopic && {
            topics: { connect: [{ id: reel.clientTopic.id }] },
          }),
        },
        select: { id: true, title: true },
      });
    } catch (error) {
      // Lost a race with a concurrent call: the other one made the card
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const winner = await findExisting(reel.clientId, autoKey);
        if (winner) return await syncAssignee(winner, reel, options.actorId);
      }
      throw error;
    }

    if (assigneeId && assigneeId !== options.actorId) {
      await notifyAssigned(assigneeId, task.title, reel.clientId, task.id);
    }
    return { created: true, taskId: task.id };
  } catch (error) {
    logger.error("[auto-tasks] ensureEditTaskForReel failed:", error);
    return { created: false, reason: "error" };
  }
}

type ExistingTask = {
  id: string;
  title: string;
  clientId: string;
  assigneeId: string | null;
  completedAt: Date | null;
  column: { isDone: boolean };
};

function findExisting(clientId: string, autoKey: string) {
  return prisma.boardTask.findFirst({
    where: { clientId, autoKey },
    select: {
      id: true,
      title: true,
      clientId: true,
      assigneeId: true,
      completedAt: true,
      column: { select: { isDone: true } },
    },
  });
}

/**
 * Reels were deleted: remove their still-open "Edit: ..." cards, which would
 * otherwise sit on the board for a video that no longer exists. Finished cards
 * stay as history (the reel link drops off on its own). Never throws.
 */
export async function removeEditTasksForReels(
  reels: { id: string; clientId: string | null }[],
): Promise<number> {
  try {
    const byClient = new Map<string, string[]>();
    for (const reel of reels) {
      if (!reel.clientId) continue;
      const keys = byClient.get(reel.clientId) ?? [];
      keys.push(editAutoKey(reel.id));
      byClient.set(reel.clientId, keys);
    }
    let removed = 0;
    for (const [clientId, keys] of byClient) {
      const result = await prisma.boardTask.deleteMany({
        where: {
          clientId,
          autoKey: { in: keys },
          completedAt: null,
          column: { isDone: false },
        },
      });
      removed += result.count;
    }
    return removed;
  } catch (error) {
    logger.error("[auto-tasks] removeEditTasksForReels failed:", error);
    return 0;
  }
}

/**
 * The editor of a reel was cleared (unassigned, or replaced by free text such as
 * "Freelancer"): take the old editor off the reel's "Edit: ..." card. Finished
 * cards are left alone, and a reel with no card gets none. Never throws.
 */
export async function clearEditTaskAssignee(
  reelId: string,
  clientId: string | null | undefined,
): Promise<EnsureEditTaskResult> {
  try {
    if (!clientId) return { created: false, reason: "no_client" };
    const existing = await findExisting(clientId, editAutoKey(reelId));
    if (!existing) return { created: false, reason: "no_task" };
    return await syncAssignee(existing, { videoEditorId: null });
  } catch (error) {
    logger.error("[auto-tasks] clearEditTaskAssignee failed:", error);
    return { created: false, reason: "error" };
  }
}

/**
 * Keep an existing card's assignee in step with the reel's editor. The new
 * editor is told about the card unless they made the change themselves.
 */
async function syncAssignee(
  task: ExistingTask,
  reel: { videoEditorId: string | null },
  actorId?: string,
): Promise<EnsureEditTaskResult> {
  const wanted = reel.videoEditorId ?? null;
  if (wanted === task.assigneeId) {
    return { created: false, taskId: task.id, reason: "exists" };
  }
  if (task.completedAt || task.column.isDone) {
    return { created: false, taskId: task.id, reason: "exists_completed" };
  }
  if (wanted) {
    const editor = await prisma.user.findUnique({
      where: { id: wanted },
      select: { id: true },
    });
    if (!editor) return { created: false, taskId: task.id, reason: "exists" };
  }

  await prisma.boardTask.update({
    where: { id: task.id },
    data: { assigneeId: wanted },
  });
  if (wanted && wanted !== actorId) {
    await notifyAssigned(wanted, task.title, task.clientId, task.id);
  }
  return { created: false, taskId: task.id, reason: "assignee_updated" };
}

async function notifyAssigned(
  userId: string,
  title: string,
  clientId: string,
  taskId: string,
) {
  await notifyUsers([userId], {
    type: "TASK_ASSIGNED",
    title: "New video to edit",
    message: `You have been assigned: ${title}`,
    link: `/tasks?client=${clientId}&task=${taskId}`,
  });
}

/**
 * The client's open "To Do" lane. Creates the default lanes if the board has
 * never been opened (same defaults and unique-name skip as ensureBoardColumns,
 * but stamped with the organization since this can run with no session).
 */
async function ensureTodoColumn(
  clientId: string,
  organizationId: string | undefined,
) {
  const findOpen = () =>
    prisma.boardColumn.findMany({
      where: { clientId, isDone: false },
      orderBy: { position: "asc" },
      select: { id: true, name: true },
    });

  let open = await findOpen();
  if (open.length === 0) {
    const anyColumn = await prisma.boardColumn.count({ where: { clientId } });
    if (anyColumn > 0) return null; // board has only "done" lanes: don't guess
    await prisma.boardColumn.createMany({
      data: DEFAULT_BOARD_COLUMNS.map((col, index) => ({
        clientId,
        name: col.name,
        color: col.color,
        isDone: col.isDone,
        position: index,
        ...(organizationId && { organizationId }),
      })),
      skipDuplicates: true,
    });
    open = await findOpen();
  }
  return pickTodoColumn(open);
}
