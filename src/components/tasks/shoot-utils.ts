import { format } from "date-fns";
import type { BoardShootRef } from "@/lib/board/types";

export const MAX_TAGGED_SHOOTS = 10;

/** Same "Mar 4, 2026" style the shoot screens use elsewhere in the app */
export function formatShootDate(iso: string): string {
  return format(new Date(iso), "MMM d, yyyy");
}

export function truncateText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * Status badge colours, same hues the shoot screens use elsewhere in the app
 * (scheduled blue, completed green, postponed yellow, cancelled red, missed
 * orange), with dark-mode variants so the badge stays readable in both themes.
 */
export function shootStatusClasses(status: string): string {
  switch (status.toLowerCase()) {
    case "scheduled":
      return "border-blue-200 bg-blue-100 text-blue-800 dark:border-blue-400/30 dark:bg-blue-500/15 dark:text-blue-300";
    case "completed":
      return "border-green-200 bg-green-100 text-green-800 dark:border-green-400/30 dark:bg-green-500/15 dark:text-green-300";
    case "postponed":
      return "border-yellow-200 bg-yellow-100 text-yellow-800 dark:border-yellow-400/30 dark:bg-yellow-500/15 dark:text-yellow-300";
    case "cancelled":
      return "border-red-200 bg-red-100 text-red-800 dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-300";
    case "missed":
      return "border-orange-200 bg-orange-100 text-orange-800 dark:border-orange-400/30 dark:bg-orange-500/15 dark:text-orange-300";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

/** Cancelled / postponed shoots read as inactive */
export function isInactiveShoot(shoot: BoardShootRef): boolean {
  return shoot.status === "cancelled" || shoot.status === "postponed";
}

/**
 * Options to pick from: the client's shoots plus the task's own, so a shoot
 * older than the 100 newest still shows (and is kept when the list is re-sent).
 */
export function mergeShootOptions(
  options: BoardShootRef[],
  own: BoardShootRef[],
): BoardShootRef[] {
  const byId = new Map<string, BoardShootRef>();
  for (const shoot of options) byId.set(shoot.id, shoot);
  for (const shoot of own) if (!byId.has(shoot.id)) byId.set(shoot.id, shoot);
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
}
