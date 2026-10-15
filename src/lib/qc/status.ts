/**
 * Internal QC status of a reel (pure: no database, safe to import from client code).
 *
 * Before a video goes to the client both the Editing Head and the Content Head must
 * approve it. Every decision is stored as a `ReelQcReview` row; only the newest row per
 * reviewer function counts, older rows are history.
 */

export const QC_FUNCTIONS = ["editing_head", "content_head"] as const;
export type QcFunction = (typeof QC_FUNCTIONS)[number];

export const QC_FUNCTION_LABELS: Record<QcFunction, string> = {
  editing_head: "Editing Head",
  content_head: "Content Head",
};

export const QC_DECISIONS = ["approved", "changes_requested"] as const;
export type QcDecision = (typeof QC_DECISIONS)[number];

export const QC_DECISION_LABELS: Record<QcDecision, string> = {
  approved: "Approved",
  changes_requested: "Changes requested",
};

export type QcStatus = "pending" | "changes_requested" | "passed";

export const QC_STATUS_LABELS: Record<QcStatus, string> = {
  pending: "Awaiting QC",
  changes_requested: "Changes requested",
  passed: "QC passed",
};

export function isQcFunction(value: unknown): value is QcFunction {
  return typeof value === "string" && (QC_FUNCTIONS as readonly string[]).includes(value);
}

export function isQcDecision(value: unknown): value is QcDecision {
  return typeof value === "string" && (QC_DECISIONS as readonly string[]).includes(value);
}

/** The columns of a `ReelQcReview` row this module needs. */
export interface QcReviewLike {
  id?: string;
  reviewerId?: string | null;
  reviewerFunction: string;
  decision: string;
  createdAt: Date | string;
}

export interface QcSummary<T extends QcReviewLike = QcReviewLike> {
  status: QcStatus;
  /** Newest decision per function, or null when that head has not decided yet. */
  latest: Record<QcFunction, T | null>;
}

function time(value: Date | string): number {
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** True when `a` is newer than `b` (same instant: the later id wins, ids are cuids). */
function isNewer(a: QcReviewLike, b: QcReviewLike): boolean {
  const diff = time(a.createdAt) - time(b.createdAt);
  if (diff !== 0) return diff > 0;
  return (a.id ?? "") > (b.id ?? "");
}

/**
 * Newest decision per function plus the overall status:
 *  - `changes_requested` when any latest decision asks for changes,
 *  - `passed` when both latest decisions are approvals given by two different people
 *    (one person holding both head titles cannot sign off alone),
 *  - `pending` otherwise (one or both heads have not decided yet).
 * Rows with an unknown function or decision are ignored. Input order does not matter.
 */
export function computeQcStatus<T extends QcReviewLike>(reviews: readonly T[]): QcSummary<T> {
  const latest: Record<QcFunction, T | null> = { editing_head: null, content_head: null };
  for (const review of reviews) {
    if (!isQcFunction(review.reviewerFunction) || !isQcDecision(review.decision)) continue;
    const current = latest[review.reviewerFunction];
    if (!current || isNewer(review, current)) latest[review.reviewerFunction] = review;
  }

  const decisions = QC_FUNCTIONS.map((fn) => latest[fn]?.decision);
  let status: QcStatus = "pending";
  if (decisions.includes("changes_requested")) status = "changes_requested";
  else if (decisions.every((d) => d === "approved")) {
    const [a, b] = QC_FUNCTIONS.map((fn) => latest[fn]?.reviewerId);
    status = a && b && a === b ? "pending" : "passed";
  }
  return { status, latest };
}

/**
 * Only reviews given after `since` count. Replacing a reel's video file creates a new asset,
 * so passing the current video's creation time drops approvals of the previous cut.
 */
export function reviewsSince<T extends QcReviewLike>(
  reviews: readonly T[],
  since: Date | string | null | undefined,
): T[] {
  if (!since) return [...reviews];
  const from = time(since);
  return reviews.filter((r) => time(r.createdAt) >= from);
}
