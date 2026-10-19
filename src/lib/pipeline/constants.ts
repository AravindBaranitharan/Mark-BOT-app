/**
 * Every number and label the content-pipeline reminders / escalations / delay attribution
 * depend on. Keep tuning here; nothing else in src/lib/pipeline hardcodes a threshold.
 *
 * What the Wynza SRD fixes:
 *  - scripts go to the client for approval 3 days before the shoot (Stage 5),
 *  - the PM is told when scripts are delayed or awaiting client feedback (Stage 5),
 *  - the PM is told when a video's client approval is "pending beyond the configured time"
 *    (Stage 9),
 *  - the Social Media team is told of upcoming posts and overdue tasks (Stage 10),
 *  - overdue editing tasks are shown and the Editing Head can reassign (Stage 7),
 *  - delays caused by internal teams and by pending client feedback must be
 *    distinguishable (rule 9).
 * The SRD gives no numbers beyond the 3-day script lead, so the day thresholds below are
 * defaults chosen here.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;

/** Stages in which a piece of work can be "waiting" on somebody, in pipeline order. */
export const PIPELINE_STAGES = [
  "topic_review",
  "topic_client_approval",
  "script_writing",
  "script_review",
  "script_client_approval",
  "editing",
  "qc",
  "client_approval",
  "posting",
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const STAGE_LABELS: Record<PipelineStage, string> = {
  topic_review: "Topic in review",
  topic_client_approval: "Topic awaiting client approval",
  script_writing: "Script being written",
  script_review: "Script awaiting approval",
  script_client_approval: "Script awaiting client approval",
  editing: "Video in editing",
  qc: "Video awaiting QC",
  client_approval: "Video awaiting client approval",
  posting: "Ready to post",
};

/** Business roles that can hold a piece of work. "client" is the external party (rule 9). */
export const PIPELINE_ROLES = [
  "script_writer",
  "content_head",
  "video_editor",
  "editing_head",
  "social_media_manager",
  "project_manager",
  "client",
] as const;

export type PipelineRole = (typeof PIPELINE_ROLES)[number];

export const ROLE_LABELS: Record<PipelineRole, string> = {
  script_writer: "Script Writer",
  content_head: "Content Head",
  video_editor: "Video Editor",
  editing_head: "Editing Head",
  social_media_manager: "Social Media Manager",
  project_manager: "Project Manager",
  client: "Client",
};

export interface StageThresholds {
  /** Days waiting before the item shows as "due soon". */
  dueSoonDays: number;
  /** Days waiting before it is overdue and the owner is reminded. */
  overdueDays: number;
  /** Days waiting before it is escalated to the relevant head and the PMs. */
  escalateDays: number;
}

/** Days an item may sit in each stage. */
export const STAGE_THRESHOLDS: Record<PipelineStage, StageThresholds> = {
  topic_review: { dueSoonDays: 2, overdueDays: 3, escalateDays: 5 },
  topic_client_approval: { dueSoonDays: 2, overdueDays: 3, escalateDays: 5 },
  script_writing: { dueSoonDays: 2, overdueDays: 3, escalateDays: 5 },
  // "Script awaiting approval > 2 days" is overdue
  script_review: { dueSoonDays: 1, overdueDays: 2, escalateDays: 4 },
  script_client_approval: { dueSoonDays: 2, overdueDays: 3, escalateDays: 5 },
  editing: { dueSoonDays: 3, overdueDays: 5, escalateDays: 8 },
  qc: { dueSoonDays: 1, overdueDays: 2, escalateDays: 4 },
  client_approval: { dueSoonDays: 2, overdueDays: 3, escalateDays: 5 },
  // Approved videos are stockpiled on purpose and posted every other day, so a long age is
  // normal; a posting date that has passed is what really makes a video late (see `dueAt`)
  posting: { dueSoonDays: 7, overdueDays: 14, escalateDays: 21 },
};

/** Stages whose owner is the client, i.e. a delay that is not the team's fault (SRD rule 9). */
export const CLIENT_STAGES: readonly PipelineStage[] = [
  "topic_client_approval",
  "script_client_approval",
  "client_approval",
];

/** SRD Stage 5: scripts reach the client for approval this many days before the shoot. */
export const SCRIPT_SHARE_LEAD_DAYS = 3;
/** A scheduled shoot older than this is treated as stale data and sets no script deadline. */
export const SHOOT_STALE_AFTER_DAYS = 7;

/** A hard deadline (shoot lead, edit task due date, posting date) this close counts as due soon. */
export const DUE_SOON_HOURS = 24;
/** A hard deadline missed by this many days escalates. */
export const ESCALATE_AFTER_DEADLINE_DAYS = 2;

/**
 * Who is told when an item is badly overdue, besides the project managers, who are always told.
 * Stages whose owners already are the heads need no extra recipients.
 */
export const ESCALATION_HEADS: Record<PipelineStage, readonly PipelineRole[]> = {
  topic_review: [],
  topic_client_approval: ["content_head"],
  script_writing: ["content_head"],
  script_review: [],
  script_client_approval: ["content_head"],
  editing: ["editing_head"],
  qc: [],
  client_approval: [],
  posting: [],
};

/** How far back the loader looks, to keep old legacy rows out of the reminders. */
export const REEL_LOOKBACK_DAYS = 90;
export const FEEDBACK_LOOKBACK_DAYS = 120;
export const TOPIC_LOOKBACK_MONTHS = 3;
/** Row caps for one load. */
export const MAX_TOPICS = 2000;
export const MAX_REELS = 3000;
export const MAX_FEEDBACK = 5000;

/** The same reminder to the same person is not repeated within this many days. */
export const REMIND_AGAIN_AFTER_DAYS = 7;
/** Safety valve for the first run on an org with a big backlog. */
export const MAX_NOTIFICATIONS_PER_ORG = 300;

/** Query parameter appended to a notification link; it carries the dedupe key. */
export const DEDUPE_PARAM = "pk";
