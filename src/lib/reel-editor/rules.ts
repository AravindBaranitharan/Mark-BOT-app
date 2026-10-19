// Pure rules for assigning a video editor to a reel - no database, safe for client code.
import type { WorkFunction } from "../work-roles/constants";
import { isManagementRole } from "../work-roles/resolve";

/** Work functions that mark someone as a video editor. */
export const REEL_EDITOR_FUNCTIONS: readonly WorkFunction[] = ["video_editor", "editing_head"];

/**
 * videoStatus values at which the assigned editor still has the reel on their plate.
 * Stashed, completed and posted reels are finished from the editor's side.
 */
export const EDITOR_QUEUE_STATUSES: readonly string[] = ["not_started", "in_editing", "in_qc"];

export function isInEditorQueue(status: string | null | undefined): boolean {
  return !!status && EDITOR_QUEUE_STATUSES.includes(status.toLowerCase());
}

export function holdsEditorFunction(functions: Iterable<string>): boolean {
  const held = new Set(functions);
  return REEL_EDITOR_FUNCTIONS.some((fn) => held.has(fn));
}

/**
 * May this (already active, same-organization) user be made a reel's editor? Mirrors the
 * script-writer rule: a member of the client's team is always fine. Beyond that, anyone
 * who holds the video editor / editing head function (by team title or staff position) or
 * a Director / Project Manager. Editors are often on a shared editing team rather than
 * each client's team, so the function is what lets them be picked.
 */
export function isEligibleReelEditor(input: {
  functions: Iterable<string>;
  onClientTeam: boolean;
  role?: string | null;
}): boolean {
  return input.onClientTeam || holdsEditorFunction(input.functions) || isManagementRole(input.role);
}

/** Name to show for a reel's editor: the assigned user's current name, else the legacy free text. */
export function reelEditorDisplayName(reel: {
  videoEditor?: string | null;
  videoEditorUser?: { name?: string | null } | null;
}): string | null {
  const fromUser = reel.videoEditorUser?.name?.trim();
  if (fromUser) return fromUser;
  const legacy = reel.videoEditor?.trim();
  return legacy ? legacy : null;
}

/** Has the editor assignment changed? (`undefined` next means the request did not touch it.) */
export function editorChanged(
  previous: string | null | undefined,
  next: string | null | undefined,
): boolean {
  if (next === undefined) return false;
  return (previous ?? null) !== (next ?? null);
}

/**
 * The editor columns a PUT /api/reels entry asks to change.
 *  - an id: the real assignment; the name text is filled in once the user is validated
 *    (`videoEditor` stays undefined here)
 *  - null: clears the assigned user; free text sent alongside (e.g. "Freelancer") is kept
 *  - free text alone: replaces any assigned user
 * Fields left out are undefined, meaning "do not touch".
 */
export function resolveEditorUpdate(input: {
  videoEditorId?: string | null;
  videoEditor?: string | null;
}): { videoEditorId?: string | null; videoEditor?: string | null } {
  if (input.videoEditorId) return { videoEditorId: input.videoEditorId };
  if (input.videoEditorId === null) {
    return input.videoEditor !== undefined
      ? { videoEditorId: null, videoEditor: input.videoEditor }
      : { videoEditorId: null, videoEditor: null };
  }
  if (input.videoEditor !== undefined) {
    return { videoEditorId: null, videoEditor: input.videoEditor };
  }
  return {};
}

/**
 * The edit card could not tell the new editor (no board lane yet, or it failed), so the
 * reel route has to send the notice itself. In every other case the card already did.
 */
export function needsDirectEditorNotice(reason: string | undefined): boolean {
  return reason === "no_column" || reason === "error";
}

/** Where a notified editor lands: the topic flow when the reel belongs to a topic, else the dashboard. */
export function reelEditorLink(reel: { clientId?: string | null; clientTopicId?: string | null }): string {
  return reel.clientId && reel.clientTopicId
    ? `/my-work/topics/${reel.clientId}/${reel.clientTopicId}`
    : "/dashboard";
}
