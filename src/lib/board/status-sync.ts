/**
 * Pure rules that keep an auto-created "Edit: ..." board task and its reel's
 * videoStatus in step (no server or database imports, so they unit test directly).
 *
 *   task finished (moved to a "done" lane)  -> reel moves forward
 *   task reopened (moved to an open lane)   -> an unfinished-by-QC reel moves back
 *   reel reaches in_qc / completed / ...    -> its edit task is finished
 *   reel goes back to in_editing / ...      -> its edit task is reopened
 *
 * The QC gate (src/lib/qc/gate.ts) is never bypassed: a reel that belongs to a
 * client topic only reaches "completed" here once the caller says QC has
 * passed; otherwise a finished task sends it to "in_qc".
 */

const EDIT_PREFIX = "edit:";

/** The reel an auto edit task belongs to, or null for any other task. */
export function reelIdFromEditKey(autoKey: string | null | undefined): string | null {
  if (!autoKey || !autoKey.startsWith(EDIT_PREFIX)) return null;
  const id = autoKey.slice(EDIT_PREFIX.length);
  return id.length > 0 ? id : null;
}

export function isEditAutoKey(autoKey: string | null | undefined): boolean {
  return reelIdFromEditKey(autoKey) !== null;
}

const norm = (status: string | null | undefined) =>
  (status ?? "").trim().toLowerCase().replace(/\s+/g, "_");

/** videoStatus values meaning editing is over (the video is in QC, with the client, or out). */
export const EDITING_OVER = ["in_qc", "stashed", "completed", "delivered", "posted", "planned_posted"];

/** True when a reel with this videoStatus no longer needs an open edit task. */
export function isEditingOver(status: string | null | undefined): boolean {
  return EDITING_OVER.includes(norm(status));
}

/** Statuses at which a video is ready for the client to review. */
export const CLIENT_REVIEW_STATUSES = ["in_qc", "stashed", "completed", "delivered"];

export function isClientReviewStatus(status: string | null | undefined): boolean {
  return !!status && CLIENT_REVIEW_STATUSES.includes(status);
}

/** What clears a stale client decision on a reel. */
export const CLIENT_APPROVAL_RESET = {
  clientApprovalStatus: null,
  clientApprovalNote: null,
  clientApprovedAt: null,
} as const;

/**
 * The client had asked for changes and the reel is now back with them for review
 * (moved into a review status, or the video link changed): their approval must be
 * reset so they are asked again. Intermediate moves such as in_editing keep the
 * client's note so the editor can still read it. Shared by PUT /api/reels and the
 * board-task sync so both treat a status move the same way.
 */
export function shouldResetClientApproval(
  existing: {
    videoStatus?: string | null;
    clientApprovalStatus?: string | null;
    link?: string | null;
  },
  update: { videoStatus?: string | null; link?: string | null },
): boolean {
  if (existing.clientApprovalStatus !== "changes_requested") return false;
  const movedToReview =
    update.videoStatus !== undefined &&
    update.videoStatus !== existing.videoStatus &&
    isClientReviewStatus(update.videoStatus);
  const linkChanged = update.link !== undefined && update.link !== existing.link;
  return movedToReview || linkChanged;
}

/** The completion date to stamp when a reel moves to completed without one. */
export function completedDateOnStatus(
  nextStatus: string | null | undefined,
  existingCompletedDate: Date | string | null | undefined,
  now: Date = new Date(),
): Date | undefined {
  return norm(nextStatus) === "completed" && !existingCompletedDate ? now : undefined;
}

/** Reel statuses that finish the edit task. */
const TASK_DONE_STATUSES = ["in_qc", "completed", "delivered", "posted"];
/** Reel statuses that put the edit task back on the board. */
const TASK_OPEN_STATUSES = ["in_editing", "not_started"];

export type TaskTarget = "done" | "open";

/**
 * Where the edit task should be for a reel that just took this status, or null
 * when the status says nothing about the task (stashed, unknown, empty).
 */
export function taskTargetForReelStatus(status: string | null | undefined): TaskTarget | null {
  const s = norm(status);
  if (TASK_DONE_STATUSES.includes(s)) return "done";
  if (TASK_OPEN_STATUSES.includes(s)) return "open";
  return null;
}

/** Does the task have to move, given the lane it is in now? */
export function shouldMoveTask(target: TaskTarget | null, taskIsDone: boolean): boolean {
  if (target === null) return false;
  return target === "done" ? !taskIsDone : taskIsDone;
}

export interface ReelSyncState {
  videoStatus: string | null | undefined;
  /** Reel belongs to a client topic, so the QC gate applies */
  clientTopicId: string | null | undefined;
  /** Both heads have approved the current cut (only meaningful with a client topic) */
  qcPassed: boolean;
}

/**
 * The status a reel moves to when its edit task is finished, or null to leave
 * it alone (editing was already over). Client-topic reels without a QC pass go
 * to in_qc; everything else is finished.
 */
export function reelStatusOnTaskDone(reel: ReelSyncState): string | null {
  if (EDITING_OVER.includes(norm(reel.videoStatus))) return null;
  if (reel.clientTopicId && !reel.qcPassed) return "in_qc";
  return "completed";
}

/**
 * The status a reel moves back to when its edit task is reopened, or null to
 * leave it alone. Only reels QC has not signed off return to editing: a
 * client-topic reel with a QC pass, a stashed/delivered/posted one, stays put.
 */
export function reelStatusOnTaskReopened(reel: ReelSyncState): string | null {
  const status = norm(reel.videoStatus);
  if (status === "in_qc") {
    return reel.clientTopicId && reel.qcPassed ? null : "in_editing";
  }
  // Legacy reels have no QC: "completed" was only the editor saying "done"
  if (status === "completed" && !reel.clientTopicId) return "in_editing";
  return null;
}
