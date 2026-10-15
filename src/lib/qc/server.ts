import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getWorkFunctions } from "@/lib/work-roles/server";
import { functionsForTitle, isManagementRole } from "@/lib/work-roles/resolve";
import { findQcGateBlocks, needsQcPass, type QcGateInput } from "./gate";
import { QC_FUNCTIONS, reviewsSince, type QcFunction } from "./status";

/**
 * Reel ids among `inputs` that may not make the requested videoStatus move yet. Only
 * topic-driven reels that are moving to a finished state touch the database; for every
 * other request this returns an empty list without a query, so legacy flows are unchanged.
 */
export async function loadQcGateBlocks(inputs: readonly QcGateInput[]): Promise<string[]> {
  const gated = inputs.filter(needsQcPass);
  if (gated.length === 0) return [];
  const reelIds = gated.map((i) => i.reelId);
  const [reviews, reels] = await Promise.all([
    prisma.reelQcReview.findMany({
      where: { reelId: { in: reelIds } },
      select: {
        id: true,
        reelId: true,
        reviewerId: true,
        reviewerFunction: true,
        decision: true,
        createdAt: true,
      },
    }),
    prisma.reel.findMany({
      where: { id: { in: reelIds } },
      select: { id: true, videoAsset: { select: { createdAt: true } } },
    }),
  ]);
  // Approvals of a video that has since been replaced no longer count
  const videoSince = new Map(reels.map((r) => [r.id, r.videoAsset?.createdAt ?? null]));
  const current = reviews.filter((r) => reviewsSince([r], videoSince.get(r.reelId)).length > 0);
  return findQcGateBlocks(gated, current);
}

/** QC functions that at least one active member of the team holds through their team title. */
async function heldOnTeam(teamId: string): Promise<Set<QcFunction>> {
  const members = await prisma.teamMembership.findMany({
    where: { teamId, user: { isActive: true } },
    select: { title: true },
  });
  const held = new Set<QcFunction>();
  for (const member of members) {
    for (const fn of functionsForTitle(member.title)) {
      if ((QC_FUNCTIONS as readonly string[]).includes(fn)) held.add(fn as QcFunction);
    }
  }
  return held;
}

/**
 * The QC functions the caller may record a decision as, for a reel whose client sits on
 * `teamId`.
 *  - Anyone holding Editing Head / Content Head on that team may record as the function
 *    they hold.
 *  - A Director / Project Manager may NOT approve on behalf of a head: the SRD wants both
 *    heads. The one exception is a function nobody on the client's team holds (or a client
 *    without a team); otherwise the reel could never pass QC, so management may record it.
 */
export async function resolveQcReviewerFunctions(
  caller: { userId: string; role: UserRole | string },
  teamId: string | null,
): Promise<QcFunction[]> {
  const mine = teamId ? await getWorkFunctions(caller.userId, { teamId }) : new Set<string>();
  const allowed = new Set<QcFunction>(QC_FUNCTIONS.filter((fn) => mine.has(fn)));

  if (isManagementRole(caller.role)) {
    const held = teamId ? await heldOnTeam(teamId) : new Set<QcFunction>();
    for (const fn of QC_FUNCTIONS) if (!held.has(fn)) allowed.add(fn);
  }
  return QC_FUNCTIONS.filter((fn) => allowed.has(fn));
}
