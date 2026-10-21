// Shared by API routes, the loader and client components - keep free of Node-only imports.
import type { PipelineRole, PipelineStage } from "./constants";

export type { PipelineRole, PipelineStage };

export type PipelineSeverity = "ok" | "due_soon" | "overdue" | "escalate";

/** Low to high; use to sort or to compare severities. */
export const SEVERITY_RANK: Record<PipelineSeverity, number> = {
  ok: 0,
  due_soon: 1,
  overdue: 2,
  escalate: 3,
};

export interface PersonRef {
  id: string;
  name: string | null;
}

/** Who holds a piece of work. `userId` is null for the client and for a role nobody fills. */
export interface PipelineOwner {
  role: PipelineRole;
  userId: string | null;
  name: string | null;
}

// ---------------------------------------------------------------------------
// Response shape of GET /api/pipeline/delays (keep stable: other screens consume it)
// ---------------------------------------------------------------------------

export interface PipelineItem {
  /** Stable id of this wait: `<stage>.<subjectId>`. */
  key: string;
  stage: PipelineStage;
  stageLabel: string;
  severity: PipelineSeverity;
  subjectType: "topic" | "reel";
  subjectId: string;
  /** Topic or reel title. */
  title: string;
  clientId: string;
  clientName: string;
  /** "YYYY-MM" of the topic the item belongs to, when known. */
  month: string | null;
  /** Who holds it right now. More than one while several heads still have to decide. */
  owners: PipelineOwner[];
  /** False when the wait is on the client's feedback (SRD rule 9), true for internal delays. */
  internal: boolean;
  /** True when nobody was assigned, so the head who should assign it is shown as the owner. */
  unassigned: boolean;
  /** ISO time the item entered this stage (best available: see delays.ts). */
  waitingSince: string;
  /** Whole and fractional days waited, one decimal. */
  waitingDays: number;
  /** ISO time of a hard deadline (script lead before a shoot, edit task due date, posting date). */
  dueAt: string | null;
  /** ISO time the item turned (or will turn) overdue. */
  overdueFrom: string;
  /** Days past the point it became overdue; 0 when it is not overdue, one decimal. */
  overdueDays: number;
  /** Who is told when this is escalated: the relevant head and the project managers. */
  escalatesTo: PipelineOwner[];
  /** In-app path to open the item. */
  link: string;
}

export interface DelayAttributionRow {
  /** User id, or `role:<role>` when nobody is assigned and for the client. */
  ownerKey: string;
  userId: string | null;
  role: PipelineRole;
  name: string | null;
  stage: PipelineStage;
  /** Items currently waiting with this owner in this stage. */
  items: number;
  /** Days those items waited inside the period. */
  waitingDays: number;
  /** Days of that wait spent past the overdue point. */
  overdueDays: number;
}

export interface DelayAttribution {
  /** "YYYY-MM" the attribution covers. */
  month: string;
  /** ISO start (inclusive) and end (exclusive) of the period. */
  from: string;
  to: string;
  rows: DelayAttributionRow[];
  totals: {
    /** Overdue days caused by the internal teams. */
    internalOverdueDays: number;
    /** Overdue days caused by clients not answering. */
    clientOverdueDays: number;
    internalWaitingDays: number;
    clientWaitingDays: number;
  };
}

export interface PipelineSummary {
  total: number;
  bySeverity: Record<PipelineSeverity, number>;
  byStage: Partial<Record<PipelineStage, number>>;
  /** Overdue or escalated items whose wait is internal. */
  internalOverdue: number;
  /** Overdue or escalated items waiting on the client. */
  clientOverdue: number;
}

export interface PipelineDelaysData {
  generatedAt: string;
  month: string;
  clientId: string | null;
  items: PipelineItem[];
  summary: PipelineSummary;
  attribution: DelayAttribution;
}

export interface PipelineDelaysResponse {
  success: true;
  data: PipelineDelaysData;
}

// ---------------------------------------------------------------------------
// Input rows (what the loader gathers; delays.ts is pure over these)
// ---------------------------------------------------------------------------

type DateLike = Date | string | null | undefined;

export interface PipelineTopicInput {
  id: string;
  name: string;
  /** "YYYY-MM" */
  month: string;
  status: string;
  scriptStatus: string;
  scriptWriter: PersonRef | null;
  /** Last change of the topic row: the best available "entered this status" time. */
  updatedAt: DateLike;
  shoot: { date: DateLike; status: string } | null;
}

export interface PipelineQcReviewInput {
  id?: string;
  reviewerId?: string | null;
  reviewerFunction: string;
  decision: string;
  createdAt: Date | string;
}

export interface PipelineReelInput {
  id: string;
  title: string;
  clientTopicId: string | null;
  videoStatus: string | null;
  editor: PersonRef | null;
  createdAt: DateLike;
  updatedAt: DateLike;
  completedDate: DateLike;
  deliveredDate: DateLike;
  /** When the current video file was uploaded. */
  videoUploadedAt: DateLike;
  qcReviews: PipelineQcReviewInput[];
  clientApprovalStatus: string | null;
  clientApprovedAt: DateLike;
  /** The auto-created "Edit: ..." board card (autoKey `edit:<reelId>`). */
  editTask: { createdAt: DateLike; dueDate: DateLike; completedAt: DateLike } | null;
  /** Scheduled posting date of the next post that is not live yet, when one is linked. */
  nextPostDate: DateLike;
}

export interface PipelineFeedbackInput {
  subjectType: string;
  subjectId: string;
  sharedAt: DateLike;
  response: string;
  respondedAt: DateLike;
  createdAt: DateLike;
}

export interface PipelineClientInput {
  id: string;
  name: string;
  contentHeads: PersonRef[];
  editingHeads: PersonRef[];
  socialMediaManager: PersonRef | null;
  topics: PipelineTopicInput[];
  reels: PipelineReelInput[];
  feedback: PipelineFeedbackInput[];
}

export interface PipelineInput {
  clients: PipelineClientInput[];
  projectManagers: PersonRef[];
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export type NotificationLevel = "due_soon" | "reminder" | "escalation";

export interface PlannedNotification {
  userId: string;
  level: NotificationLevel;
  /** `<level>.<item key>`; also carried in the link so a repeat can be spotted. */
  dedupeKey: string;
  itemKey: string;
  type: "TASK_ASSIGNED" | "APPROVAL_REQUESTED";
  title: string;
  message: string;
  /** Item link plus the dedupe parameter. */
  link: string;
}
