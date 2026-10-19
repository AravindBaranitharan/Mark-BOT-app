import { prisma } from "@/lib/db";
import { clientTeamIds } from "@/lib/clients/team-ids";
import { isOwnedByCallerOrg } from "@/lib/db/assert-owned";
import { logger } from "@/lib/logger";
import { notifyUsers } from "@/lib/notifications/notify";
import { resolveWorkFunctions } from "@/lib/work-roles/resolve";
import { clearEditTaskAssignee, ensureEditTaskForReel } from "@/lib/board/auto-tasks";
import {
  holdsEditorFunction,
  isEligibleReelEditor,
  needsDirectEditorNotice,
  reelEditorLink,
} from "./rules";

// Not a discriminated union: the project compiles with strict off, where that does not narrow
export interface ReelEditorCheck {
  ok: boolean;
  name?: string;
  error?: string;
}

const displayName = (user: { name: string | null; email: string }) =>
  user.name?.trim() || user.email.split("@")[0];

/**
 * Can `userId` be assigned as the editor of a reel of `clientId`? The user must be an
 * active member of the caller's organization (tenant-scoped lookups) and either sit on the
 * client's team or hold the video editor / editing head function. Returns the name to keep
 * in the legacy `videoEditor` text column.
 */
export async function resolveReelEditor(userId: string, clientId: string | null): Promise<ReelEditorCheck> {
  if (!(await isOwnedByCallerOrg("user", userId))) {
    return { ok: false, error: "Video editor not found" };
  }
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    select: {
      name: true,
      email: true,
      role: true,
      position: true,
      teamMemberships: { select: { teamId: true, title: true } },
    },
  });
  if (!user) return { ok: false, error: "Video editor must be an active member of staff" };

  const teamIds = clientId ? await clientTeamIds(clientId) : [];
  const onClientTeam = user.teamMemberships.some((m) => teamIds.includes(m.teamId));
  const functions = resolveWorkFunctions(user.teamMemberships, user.position);

  if (!isEligibleReelEditor({ functions, onClientTeam, role: user.role })) {
    return {
      ok: false,
      error: "Video editor must be on this client's team or hold a video editor role",
    };
  }
  return { ok: true, name: displayName(user) };
}

export interface ReelEditorCandidate {
  id: string;
  name: string;
  position: string | null;
  /** Holds the video editor / editing head function */
  isEditor: boolean;
  onClientTeam: boolean;
}

/** Active staff who may be picked as the editor of this client's reels (editors first). */
export async function listReelEditorCandidates(clientId: string): Promise<ReelEditorCandidate[]> {
  const teamIds = await clientTeamIds(clientId);
  const users = await prisma.user.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      email: true,
      position: true,
      teamMemberships: { select: { teamId: true, title: true } },
    },
    orderBy: { name: "asc" },
  });
  const candidates: ReelEditorCandidate[] = [];
  for (const user of users) {
    const isEditor = holdsEditorFunction(resolveWorkFunctions(user.teamMemberships, user.position));
    const onClientTeam = user.teamMemberships.some((m) => teamIds.includes(m.teamId));
    if (!isEditor && !onClientTeam) continue;
    candidates.push({
      id: user.id,
      name: displayName(user),
      position: user.position,
      isEditor,
      onClientTeam,
    });
  }
  return candidates.sort((a, b) => Number(b.isEditor) - Number(a.isEditor));
}

/**
 * Side effects of a reel losing its assigned editor (unassigned, or replaced by free text):
 * the "Edit: ..." card stops pointing at the old editor. Never throws.
 */
export async function afterReelEditorCleared(reel: { id: string; clientId: string | null }) {
  try {
    await clearEditTaskAssignee(reel.id, reel.clientId);
  } catch (error) {
    logger.error("Failed to clear edit task assignee:", error);
  }
}

/**
 * Side effects of a reel getting a new editor: make sure its edit task exists, which also
 * tells the editor ("New video to edit"), so there is exactly one notice per assignment. Only
 * when no card could be made (no board lane, a failure) is the editor told directly. Never
 * throws, so a failure here can't fail the reel request.
 */
export async function afterReelEditorAssigned(
  reel: { id: string; clientId: string | null; clientTopicId: string | null; topics: string | null },
  editorId: string,
  assignedById: string,
) {
  let reason: string | undefined;
  try {
    ({ reason } = await ensureEditTaskForReel(reel.id, { actorId: assignedById }));
  } catch (error) {
    reason = "error";
    logger.error("Failed to ensure edit task for reel:", error);
  }
  if (!needsDirectEditorNotice(reason)) return;
  if (editorId === assignedById) return;
  try {
    const client = reel.clientId
      ? await prisma.client.findUnique({ where: { id: reel.clientId }, select: { name: true } })
      : null;
    const topic = reel.topics?.trim();
    await notifyUsers([editorId], {
      type: "TASK_ASSIGNED",
      title: "Reel assigned to you for editing",
      message: `${topic ? `"${topic}"` : "A reel"}${client?.name ? ` for ${client.name}` : ""} was assigned to you to edit.`,
      link: reelEditorLink(reel),
    });
  } catch (error) {
    logger.error("Failed to notify reel editor:", error);
  }
}
