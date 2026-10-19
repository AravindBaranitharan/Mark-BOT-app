// Shared by API routes and client components — keep free of Node-only imports.

/** Approval statuses: the only ones a script can have. */
export const SCRIPT_STATUSES = [
  { value: "draft", label: "Draft", badge: "bg-gray-100 text-gray-700" },
  { value: "in_review", label: "In Review", badge: "bg-blue-100 text-blue-800" },
  { value: "approved", label: "Approved", badge: "bg-green-100 text-green-800" },
  {
    value: "changes_requested",
    label: "Changes Requested",
    badge: "bg-amber-100 text-amber-800",
  },
  { value: "rejected", label: "Rejected", badge: "bg-red-100 text-red-800" },
  { value: "on_hold", label: "On Hold", badge: "bg-purple-100 text-purple-800" },
] as const;

/**
 * Production stages, the same ones (keys and labels) as the columns of the content dashboard
 * and the client tracker (REEL_STAGES in src/lib/tracker/progress.ts), so a topic's status and
 * the dashboard read alike.
 */
export const PRODUCTION_STATUSES = [
  { value: "shot", label: "Shot", badge: "bg-sky-100 text-sky-800" },
  { value: "editing", label: "In editing", badge: "bg-indigo-100 text-indigo-800" },
  { value: "qc_pending", label: "QC pending", badge: "bg-amber-100 text-amber-800" },
  { value: "qc_passed", label: "QC passed", badge: "bg-teal-100 text-teal-800" },
  { value: "completed", label: "Completed", badge: "bg-emerald-100 text-emerald-800" },
  { value: "delivered", label: "Delivered", badge: "bg-cyan-100 text-cyan-800" },
  { value: "posted", label: "Posted", badge: "bg-green-200 text-green-900" },
] as const;

/** Everything a topic's status can be: the approval statuses, then the production stages. */
export const TOPIC_STATUSES = [...SCRIPT_STATUSES, ...PRODUCTION_STATUSES] as const;

export type TopicStatus = (typeof TOPIC_STATUSES)[number]["value"];
export type ScriptStatus = (typeof SCRIPT_STATUSES)[number]["value"];

export const TOPIC_STATUS_VALUES = TOPIC_STATUSES.map((s) => s.value) as [
  TopicStatus,
  ...TopicStatus[],
];

/** A script only ever has an approval status, never a production stage. */
export const SCRIPT_STATUS_VALUES = SCRIPT_STATUSES.map((s) => s.value) as [
  ScriptStatus,
  ...ScriptStatus[],
];

export const DEFAULT_TOPIC_STATUS: TopicStatus = "draft";

export function getTopicStatus(value: string | null | undefined) {
  return TOPIC_STATUSES.find((s) => s.value === value) ?? TOPIC_STATUSES[0];
}

/**
 * Map free text from a spreadsheet ("In-Review", "request to be changed",
 * "Change requested") onto a known status. Returns null when unrecognised so
 * the caller can fall back to the default.
 */
export function parseTopicStatus(raw: unknown): TopicStatus | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!key) return null;
  if (TOPIC_STATUS_VALUES.includes(key as TopicStatus)) return key as TopicStatus;

  const aliases: Record<string, TopicStatus> = {
    review: "in_review",
    under_review: "in_review",
    pending: "in_review",
    accepted: "approved",
    approve: "approved",
    reject: "rejected",
    not_approved: "rejected",
    change_requested: "changes_requested",
    request_changes: "changes_requested",
    requested_changes: "changes_requested",
    request_to_be_changed: "changes_requested",
    needs_changes: "changes_requested",
    declined: "rejected",
    hold: "on_hold",
    in_editing: "editing",
    edited: "editing",
    qc: "qc_pending",
    in_qc: "qc_pending",
    qc_done: "qc_passed",
    done: "completed",
    live: "posted",
  };
  return aliases[key] ?? null;
}

export const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "2026-10" -> "October 2026" (or "Oct 2026" with style "short"). Falls back to the raw key. */
export function formatMonthKey(key: string, style: "long" | "short" = "long"): string {
  const [y, m] = key.split("-").map(Number);
  if (!y || !m) return key;
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: style, year: "numeric" });
}

/**
 * What makes two topic names "the same" within a client and month: case and extra
 * whitespace don't count. Stored as `ClientTopic.nameKey`, which carries the unique index.
 */
export const topicNameKey = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();

export const MAX_SCRIPT_LENGTH = 50000;

/** Script statuses a script writer (without manager rights) may set on their own topic. */
export const WRITER_SCRIPT_STATUSES: readonly string[] = ["draft", "in_review"];

/**
 * Script statuses in which the assigned writer may still edit the script. Once a
 * manager has approved, rejected or held a script it is locked for the writer, so
 * an approval can't be quietly undone or the text changed under it. A manager sets
 * "changes requested" to send it back, which reopens it for the writer.
 */
export const WRITER_EDITABLE_SCRIPT_STATUSES: readonly string[] = [
  "draft",
  "in_review",
  "changes_requested",
];

export const MAX_TOPIC_NAME = 300;
export const MAX_TOPIC_TYPE = 60;

/** A user shown on a topic, e.g. its script writer. */
export interface TopicPerson {
  id: string;
  name: string | null;
  email: string;
  avatar: string | null;
}
