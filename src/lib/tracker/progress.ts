/**
 * Client Tracker roll-up (pure: no database, safe to import from client code and tests).
 *
 * For one client and one month ("YYYY-MM") this turns the raw topic, reel and posting rows
 * into the numbers the tracker page shows: target vs live videos, a stage funnel for the
 * reels, and one row per topic. The API route only loads rows and calls `buildTracker`.
 */
import { computeQcStatus, reviewsSince, type QcReviewLike } from "../qc/status";
import { DEFAULT_MONTHLY_VIDEO_TARGET, resolveMonthlyVideoTarget } from "../clients/monthly-target";

export { DEFAULT_MONTHLY_VIDEO_TARGET };

/** Furthest point a reel has reached, in production order. */
export const REEL_STAGES = [
  "shot",
  "editing",
  "qc_pending",
  "qc_passed",
  "completed",
  "delivered",
  "posted",
] as const;
export type ReelStage = (typeof REEL_STAGES)[number];

export const REEL_STAGE_LABELS: Record<ReelStage, string> = {
  shot: "Shot",
  editing: "In editing",
  qc_pending: "QC pending",
  qc_passed: "QC passed",
  completed: "Completed",
  delivered: "Delivered",
  posted: "Posted",
};

const STAGE_RANK: Record<ReelStage, number> = Object.fromEntries(
  REEL_STAGES.map((s, i) => [s, i]),
) as Record<ReelStage, number>;

export interface TrackerTopicInput {
  id: string;
  name: string;
  status: string;
  scriptStatus: string;
  /** Whether the script has any text. The text itself never goes into the tracker. */
  hasScript: boolean;
}

export interface TrackerReelInput {
  id: string;
  clientTopicId: string | null;
  videoStatus: string | null;
  completedDate?: Date | string | null;
  deliveredDate?: Date | string | null;
  /** Assigned editor (real user), falling back to the legacy free-text name. */
  editorName?: string | null;
  /** When the current video file was uploaded; QC approvals of an older cut are ignored. */
  videoUploadedAt?: Date | string | null;
  qcReviews?: readonly QcReviewLike[];
}

export interface TrackerInput {
  month: string;
  /** Client.monthlyVideoTarget */
  target: number | null | undefined;
  topics: readonly TrackerTopicInput[];
  /** Reels of this month's topics. */
  reels: readonly TrackerReelInput[];
  /** ClientPostingRecord rows for the month whose status is in LIVE_POSTING_STATUSES. */
  liveCount: number;
  /** LIVE_VIDEOS_BEFORE_SHOOT_PROMPT */
  shootPromptThreshold: number;
  /** ClientPostingMonthCounter.shootPromptSentAt */
  shootPromptSentAt?: Date | string | null;
}

export type StageCounts = Record<ReelStage, number>;

export interface TrackerTopicRow {
  id: string;
  name: string;
  status: string;
  scriptStatus: string;
  hasScript: boolean;
  reelCount: number;
  /** Furthest stage across the topic's reels, or null when it has no reel yet. */
  furthestStage: ReelStage | null;
  editorName: string | null;
}

export interface TrackerSummary {
  month: string;
  target: number;
  live: number;
  /** target - live, never below 0 */
  remaining: number;
  /** live / target as a whole percent, capped at 100 */
  percentLive: number;
  topics: {
    total: number;
    byStatus: Record<string, number>;
    byScriptStatus: Record<string, number>;
    /** Topics whose script has text */
    scripted: number;
    /** Topics whose script status is "approved" */
    scriptApproved: number;
    /** Topics whose topic status is "approved" */
    approved: number;
  };
  reels: {
    total: number;
    /** Reels whose furthest stage is exactly this one. */
    current: StageCounts;
    /** Reels that got at least this far (a posted reel counts in every stage). */
    reached: StageCounts;
    /** Reels in QC that are not yet passed (pending or sent back with changes). */
    qcPending: number;
    qcPassed: number;
    inEditing: number;
    completed: number;
    delivered: number;
    posted: number;
  };
  shootPrompt: {
    threshold: number;
    reached: boolean;
    sent: boolean;
    sentAt: string | null;
  };
  topicRows: TrackerTopicRow[];
}

const hasDate = (d: Date | string | null | undefined) => !!d && !Number.isNaN(new Date(d).getTime());

/** The furthest stage one reel has reached. */
export function reelStage(reel: TrackerReelInput): ReelStage {
  const status = (reel.videoStatus ?? "").toLowerCase();
  if (status === "posted") return "posted";
  // A stale completed/delivered date must not hold a reel that was sent back for more editing
  const sentBack = status === "in_editing";
  if (status === "delivered" || (!sentBack && hasDate(reel.deliveredDate))) return "delivered";
  if (status === "completed" || (!sentBack && hasDate(reel.completedDate))) return "completed";

  const reviews = reviewsSince(reel.qcReviews ?? [], reel.videoUploadedAt);
  const qc = computeQcStatus(reviews);
  if (qc.status === "passed") return "qc_passed";
  const hasDecision = qc.latest.editing_head !== null || qc.latest.content_head !== null;
  if (status === "in_qc" || status === "stashed" || hasDecision) return "qc_pending";
  if (status === "in_editing") return "editing";
  return "shot";
}

const emptyCounts = (): StageCounts => ({
  shot: 0,
  editing: 0,
  qc_pending: 0,
  qc_passed: 0,
  completed: 0,
  delivered: 0,
  posted: 0,
});

const toIso = (d: Date | string | null | undefined): string | null => {
  if (!d) return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

function bump(map: Record<string, number>, key: string) {
  map[key] = (map[key] ?? 0) + 1;
}

export function buildTracker(input: TrackerInput): TrackerSummary {
  const target = resolveMonthlyVideoTarget(input.target);
  const live = Math.max(0, Math.floor(input.liveCount || 0));

  // Topics
  const byStatus: Record<string, number> = {};
  const byScriptStatus: Record<string, number> = {};
  let scripted = 0;
  let scriptApproved = 0;
  let approved = 0;
  for (const t of input.topics) {
    bump(byStatus, t.status);
    bump(byScriptStatus, t.scriptStatus);
    if (t.hasScript) scripted++;
    if (t.scriptStatus === "approved") scriptApproved++;
    // A topic in a production stage got there by being approved
    if (t.status === "approved" || (REEL_STAGES as readonly string[]).includes(t.status)) approved++;
  }

  // Reels, grouped per topic as we go
  const current = emptyCounts();
  const perTopic = new Map<string, { stage: ReelStage; count: number; editors: string[] }>();
  for (const reel of input.reels) {
    const stage = reelStage(reel);
    current[stage]++;
    if (!reel.clientTopicId) continue;
    const entry = perTopic.get(reel.clientTopicId) ?? { stage, count: 0, editors: [] };
    entry.count++;
    if (STAGE_RANK[stage] > STAGE_RANK[entry.stage]) entry.stage = stage;
    const editor = reel.editorName?.trim();
    if (editor && !entry.editors.includes(editor)) entry.editors.push(editor);
    perTopic.set(reel.clientTopicId, entry);
  }

  // Cumulative: a reel counts in every stage up to the one it reached
  const reached = emptyCounts();
  REEL_STAGES.forEach((stage, i) => {
    reached[stage] = REEL_STAGES.slice(i).reduce((sum, s) => sum + current[s], 0);
  });

  const topicRows: TrackerTopicRow[] = input.topics.map((t) => {
    const info = perTopic.get(t.id);
    return {
      id: t.id,
      name: t.name,
      status: t.status,
      scriptStatus: t.scriptStatus,
      hasScript: t.hasScript,
      reelCount: info?.count ?? 0,
      furthestStage: info?.stage ?? null,
      editorName: info && info.editors.length > 0 ? info.editors.join(", ") : null,
    };
  });

  const sentAt = toIso(input.shootPromptSentAt);
  return {
    month: input.month,
    target,
    live,
    remaining: Math.max(0, target - live),
    percentLive: Math.min(100, Math.round((live / target) * 100)),
    topics: {
      total: input.topics.length,
      byStatus,
      byScriptStatus,
      scripted,
      scriptApproved,
      approved,
    },
    reels: {
      total: input.reels.length,
      current,
      reached,
      qcPending: current.qc_pending,
      qcPassed: current.qc_passed,
      inEditing: current.editing,
      completed: current.completed,
      delivered: current.delivered,
      posted: current.posted,
    },
    shootPrompt: {
      threshold: input.shootPromptThreshold,
      reached: live >= input.shootPromptThreshold,
      sent: sentAt !== null,
      sentAt,
    },
    topicRows,
  };
}
