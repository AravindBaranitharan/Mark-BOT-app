import { computeQcStatus, type QcReviewLike } from "./status";

/**
 * Soft stage gate: a reel that belongs to a client topic (the topic-driven flow) may not
 * be moved on to a finished state until both heads have approved it. Reels without a
 * `clientTopicId` (all legacy reels) are never gated. Pure: no database.
 */

/** videoStatus values that mean the video is finished / on its way to the audience. */
export const QC_GATED_STATUSES: readonly string[] = ["completed", "posted", "delivered"];

export function isQcGatedStatus(status: string | null | undefined): boolean {
  return !!status && QC_GATED_STATUSES.includes(status.toLowerCase());
}

export interface QcGateInput {
  reelId: string;
  clientTopicId: string | null | undefined;
  /** The reel's current videoStatus. */
  currentStatus: string | null | undefined;
  /** The videoStatus the request wants to set (undefined when it does not touch the status). */
  nextStatus: string | null | undefined;
}

/** True when the move needs QC to have passed first. Only an actual change of status counts. */
export function needsQcPass(input: QcGateInput): boolean {
  if (!input.clientTopicId) return false;
  if (input.nextStatus === undefined || input.nextStatus === null) return false;
  if (!isQcGatedStatus(input.nextStatus)) return false;
  return (input.currentStatus ?? "").toLowerCase() !== input.nextStatus.toLowerCase();
}

export const QC_GATE_MESSAGE =
  "Both the Editing Head and the Content Head must approve this video in QC before it can be marked completed or posted.";

/**
 * The reel ids among `inputs` whose requested move is blocked, given the QC reviews
 * recorded so far (any order, any reels).
 */
export function findQcGateBlocks(
  inputs: readonly QcGateInput[],
  reviews: readonly (QcReviewLike & { reelId: string })[],
): string[] {
  const byReel = new Map<string, (QcReviewLike & { reelId: string })[]>();
  for (const review of reviews) {
    const list = byReel.get(review.reelId) ?? [];
    list.push(review);
    byReel.set(review.reelId, list);
  }
  return inputs
    .filter(needsQcPass)
    .filter((input) => computeQcStatus(byReel.get(input.reelId) ?? []).status !== "passed")
    .map((input) => input.reelId);
}
