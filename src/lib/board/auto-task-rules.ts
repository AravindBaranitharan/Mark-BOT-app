/**
 * Pure rules for the board tasks the system creates on its own (no server or
 * database imports, so they can be unit tested directly).
 */
import { isEditingOver } from "./status-sync";

/** Idempotency key of the "edit this video" task for a reel. */
export function editAutoKey(reelId: string): string {
  return `edit:${reelId}`;
}

const MAX_TITLE = 200;

/**
 * "Edit: <topic or reel title> — <client name>". Falls back to "Untitled reel"
 * when the reel has no topic or title text.
 */
export function editTaskTitle(input: {
  clientTopicName?: string | null;
  topicName?: string | null;
  reelTitle?: string | null;
  clientName: string;
}): string {
  const clean = (v?: string | null) => (v ?? "").replace(/\s+/g, " ").trim();
  const subject =
    clean(input.clientTopicName) ||
    clean(input.topicName) ||
    clean(input.reelTitle) ||
    "Untitled reel";
  const suffix = ` — ${clean(input.clientName)}`;
  const prefix = "Edit: ";
  const room = MAX_TITLE - prefix.length - suffix.length;
  const trimmed =
    subject.length > room
      ? `${subject.slice(0, Math.max(room - 1, 1))}…`
      : subject;
  return `${prefix}${trimmed}${suffix}`;
}

/**
 * True when a reel's editing is already over (in QC, stashed, completed,
 * delivered or posted), so no open edit task should be created for it. Uses the
 * same list as the status sync so the two can not disagree.
 */
export function isReelEditingFinished(reel: {
  videoStatus?: string | null;
}): boolean {
  return isEditingOver(reel.videoStatus);
}

/**
 * Pick the lane new auto tasks land in from a client's open (not "done")
 * columns, which must be sorted by position: the one named "To Do" if there is
 * one, else the first. Returns null when there are none.
 */
export function pickTodoColumn<T extends { name: string }>(
  openColumns: T[],
): T | null {
  if (openColumns.length === 0) return null;
  return (
    openColumns.find((c) => /^to[\s-]?do$/i.test(c.name.trim())) ??
    openColumns[0]
  );
}
