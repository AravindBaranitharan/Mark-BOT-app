import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { publish } from "@/lib/pubsub";
import { notifyClient } from "@/lib/notifications/notify";
import { invalidateReelCache } from "@/lib/cache/reels";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { loadQcGateBlocks } from "@/lib/qc/server";
import { editAutoKey, pickTodoColumn } from "@/lib/board/auto-task-rules";
import { isTaskLocked } from "@/lib/board/rollover";
import { currentWeekStart } from "@/lib/board/weeks";
import {
  CLIENT_APPROVAL_RESET,
  completedDateOnStatus,
  isClientReviewStatus,
  reelIdFromEditKey,
  reelStatusOnTaskDone,
  reelStatusOnTaskReopened,
  shouldMoveTask,
  shouldResetClientApproval,
  taskTargetForReelStatus,
} from "@/lib/board/status-sync";

/**
 * Two-way sync between an auto "Edit: ..." board task and its reel's videoStatus.
 *
 * Both directions write straight to the database and never call each other or
 * the routes, so a sync can not trigger a second sync. Both are best-effort:
 * they run after the caller's own write succeeded, log every failure and never
 * throw. Callers pass the id of the user whose action caused the change.
 */

const STATUS_LABELS: Record<string, string> = {
  not_started: "Not Started",
  in_editing: "In Editing",
  stashed: "Stashed",
  in_qc: "In QC",
  completed: "Completed",
  posted: "Posted",
};
const label = (status?: string | null) =>
  status ? (STATUS_LABELS[status] ?? status) : "Not set";

/** Task finished or reopened on the board: move the matching reel. */
export async function syncReelFromTaskMove(input: {
  autoKey: string | null | undefined;
  clientId: string;
  wasDone: boolean;
  nowDone: boolean;
  userId: string;
}): Promise<{ changed: boolean; reason?: string; to?: string }> {
  try {
    const reelId = reelIdFromEditKey(input.autoKey);
    if (!reelId) return { changed: false, reason: "not_edit_task" };
    if (input.wasDone === input.nowDone) return { changed: false, reason: "no_change" };

    const reel = await prisma.reel.findUnique({
      where: { id: reelId },
      select: {
        id: true,
        topics: true,
        videoStatus: true,
        videoEditor: true,
        clientId: true,
        shootId: true,
        clientTopicId: true,
        clientApprovalStatus: true,
        completedDate: true,
        shoot: { select: { teamId: true, title: true } },
      },
    });
    if (!reel || reel.clientId !== input.clientId) {
      return { changed: false, reason: "reel_not_found" };
    }

    // Ask the QC gate itself whether a finish is allowed, rather than guessing
    let qcPassed = false;
    if (reel.clientTopicId) {
      const blocked = await loadQcGateBlocks([
        {
          reelId: reel.id,
          clientTopicId: reel.clientTopicId,
          currentStatus: "in_qc",
          nextStatus: "completed",
        },
      ]);
      qcPassed = blocked.length === 0;
    }

    const state = {
      videoStatus: reel.videoStatus,
      clientTopicId: reel.clientTopicId,
      qcPassed,
    };
    const next = input.nowDone ? reelStatusOnTaskDone(state) : reelStatusOnTaskReopened(state);
    if (!next || next === reel.videoStatus) {
      return { changed: false, reason: "reel_unchanged" };
    }

    // Same side effects as a status change through PUT /api/reels: a client who
    // had asked for changes is asked again, and a completed reel gets its date.
    const resetApproval = shouldResetClientApproval(reel, { videoStatus: next });
    const completedDate = completedDateOnStatus(next, reel.completedDate);

    // Only write if nobody changed the status since we read it
    const result = await prisma.reel.updateMany({
      where: { id: reel.id, videoStatus: reel.videoStatus },
      data: {
        videoStatus: next,
        ...(completedDate && { completedDate }),
        ...(resetApproval && CLIENT_APPROVAL_RESET),
      },
    });
    if (result.count === 0) return { changed: false, reason: "reel_changed_meanwhile" };

    await createActivityLog({
      userId: input.userId,
      action: "updated",
      entityType: "reel",
      entityId: reel.id,
      description: `Video status changed to "${label(next)}" for topic "${reel.topics || "Unknown topic"}" (edit task ${input.nowDone ? "completed" : "reopened"})`,
      metadata: { reelId: reel.id, topic: reel.topics, source: "board_task_sync" },
      oldValues: { videoStatus: label(reel.videoStatus) },
      newValues: { videoStatus: label(next) },
      teamId: reel.shoot?.teamId ?? undefined,
    });

    await invalidateReelCache(reel.clientId, reel.shootId);
    try {
      const updated = { ...reel, videoStatus: next };
      await publish("reels:updated", { reel: updated, userId: input.userId });
      if (reel.clientId) {
        await publish(`reels:client:${reel.clientId}`, {
          reel: updated,
          action: "updated",
          userId: input.userId,
        });
      }
      if (reel.shootId) {
        await publish(`reels:shoot:${reel.shootId}`, {
          reel: updated,
          action: "updated",
          userId: input.userId,
        });
      }
    } catch (error) {
      logger.error("[status-sync] publish failed:", error);
    }

    // Same rule as the reels route: tell the client on the first move into review
    if (
      resetApproval ||
      (isClientReviewStatus(next) &&
        !isClientReviewStatus(reel.videoStatus) &&
        reel.clientApprovalStatus !== "approved")
    ) {
      const topic = reel.topics?.trim();
      await notifyClient(reel.clientId, {
        type: "APPROVAL_REQUESTED",
        title: "Video ready for review",
        message: topic
          ? `"${topic}" is ready for your review.`
          : "A new video is ready for your review.",
        link: `/client-portal/content/${reel.id}`,
      });
    }
    return { changed: true, to: next };
  } catch (error) {
    logger.error("[status-sync] syncReelFromTaskMove failed:", error);
    return { changed: false, reason: "error" };
  }
}

/**
 * A reel's videoStatus changed: finish or reopen its edit task (autoKey
 * `edit:<reelId>`). Finished tasks go to the board's first "done" lane and stay
 * in the week they were finished; reopened ones return to the "To Do" lane in
 * the current week. A task that is locked (finished in a past week) is left alone.
 */
export async function syncEditTaskFromReelStatus(input: {
  reelId: string;
  clientId: string | null | undefined;
  videoStatus: string | null | undefined;
  userId: string;
}): Promise<{ changed: boolean; reason?: string }> {
  try {
    const target = taskTargetForReelStatus(input.videoStatus);
    if (!target || !input.clientId) return { changed: false, reason: "no_target" };

    const task = await prisma.boardTask.findFirst({
      where: { clientId: input.clientId, autoKey: editAutoKey(input.reelId) },
      select: {
        id: true,
        title: true,
        columnId: true,
        completedAt: true,
        weekStart: true,
        column: { select: { isDone: true, name: true } },
      },
    });
    if (!task) return { changed: false, reason: "no_task" };
    if (!shouldMoveTask(target, task.column.isDone)) {
      return { changed: false, reason: "already_in_place" };
    }
    if (isTaskLocked(task)) return { changed: false, reason: "locked" };

    const columns = await prisma.boardColumn.findMany({
      where: { clientId: input.clientId },
      orderBy: { position: "asc" },
      select: { id: true, name: true, isDone: true },
    });
    const destination =
      target === "done"
        ? columns.find((c) => c.isDone)
        : pickTodoColumn(columns.filter((c) => !c.isDone));
    if (!destination) return { changed: false, reason: "no_column" };

    const last = await prisma.boardTask.aggregate({
      where: { columnId: destination.id },
      _max: { position: true },
    });
    await prisma.boardTask.update({
      where: { id: task.id },
      data: {
        columnId: destination.id,
        position: (last._max.position ?? -1) + 1,
        completedAt: target === "done" ? (task.completedAt ?? new Date()) : null,
        weekStart: currentWeekStart(),
      },
    });

    // Close the gap left in the lane the task came from
    const siblings = await prisma.boardTask.findMany({
      where: { columnId: task.columnId },
      orderBy: { position: "asc" },
      select: { id: true, position: true },
    });
    await Promise.all(
      siblings.map((t, index) =>
        t.position === index
          ? Promise.resolve()
          : prisma.boardTask.update({ where: { id: t.id }, data: { position: index } }),
      ),
    );

    await createActivityLog({
      userId: input.userId,
      action: "updated",
      entityType: "board_task",
      entityId: task.id,
      description: `Moved task "${task.title}" from ${task.column.name} to ${destination.name} (video status changed)`,
      metadata: {
        clientId: input.clientId,
        fromColumnId: task.columnId,
        toColumnId: destination.id,
        source: "reel_status_sync",
      },
    });
    return { changed: true };
  } catch (error) {
    logger.error("[status-sync] syncEditTaskFromReelStatus failed:", error);
    return { changed: false, reason: "error" };
  }
}
