import { differenceInCalendarDays, format, isSameYear } from "date-fns";

export type DueTone = "normal" | "soon" | "overdue";

export interface DueInfo {
  label: string;
  tone: DueTone;
  /** Screen-reader / tooltip wording */
  description: string;
}

/**
 * Chip data for a due date. Amber when due within 2 days, red when overdue
 * (but never in a done lane: finished work is not late).
 */
export function getDueInfo(dueIso: string, inDoneLane: boolean): DueInfo {
  const due = new Date(dueIso);
  const now = new Date();
  const days = differenceInCalendarDays(due, now);

  let label: string;
  if (days === 0) label = "Today";
  else if (days === 1) label = "Tomorrow";
  else if (days === -1) label = "Yesterday";
  else label = format(due, isSameYear(due, now) ? "MMM d" : "MMM d, yyyy");

  if (inDoneLane) {
    return { label, tone: "normal", description: `Due ${format(due, "PPP")}` };
  }
  if (days < 0) {
    return {
      label,
      tone: "overdue",
      description: `Overdue, was due ${format(due, "PPP")}`,
    };
  }
  if (days <= 2) {
    return {
      label,
      tone: "soon",
      description: `Due soon, ${format(due, "PPP")}`,
    };
  }
  return { label, tone: "normal", description: `Due ${format(due, "PPP")}` };
}

/** Local noon, so the calendar day survives timezone conversion either way. */
export function dateToDueIso(date: Date): string {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    12,
    0,
    0,
  ).toISOString();
}

/** "just now", "5m ago", "2h ago", "3d ago", then "MMM d" */
export function shortAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const seconds = Math.max(0, Math.floor((now.getTime() - then.getTime()) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return format(then, isSameYear(then, now) ? "MMM d" : "MMM d, yyyy");
}
