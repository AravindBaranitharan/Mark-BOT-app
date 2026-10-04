import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

/**
 * Which of a client's shoots a task can be tagged with:
 *  - scheduled shoots that haven't passed yet (today or later),
 *  - completed shoots,
 *  - postponed shoots.
 * Cancelled shoots and "missed" ones are left out. The app derives "missed"
 * as: still `scheduled` but the shoot's date is before today (see
 * getEffectiveStatus in shoot-pipeline-cards.tsx).
 *
 * "Today" is the start of the current UTC day, matching how shoot dates are
 * stored (midnight UTC of the picked day).
 */
export function taggableShootWhere(now = new Date()): Prisma.ShootWhereInput {
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);

  return {
    OR: [
      { status: { in: ["completed", "postponed"] } },
      { status: "scheduled", date: { gte: startOfToday } },
    ],
  };
}

/**
 * Check a list of shoot ids before they are written to a task.
 *  - every id must belong to this client (prisma is already scoped to the
 *    caller's organization), and
 *  - every id must be taggable, except shoots the task already carries
 *    (`alreadyTaggedIds`): a shoot that was cancelled or became "missed" after
 *    it was tagged stays on the task and must not block other edits.
 * Returns an error message, or null when OK. Duplicate ids are ignored.
 */
export async function checkShootsBelongToClient(
  clientId: string,
  shootIds: string[],
  alreadyTaggedIds: string[] = [],
): Promise<string | null> {
  const unique = [...new Set(shootIds)];
  if (unique.length === 0) return null;

  const ofClient = await prisma.shoot.count({
    where: { id: { in: unique }, clientId },
  });
  if (ofClient !== unique.length) {
    return "One or more shoots don't belong to this client";
  }

  const allowed = await prisma.shoot.count({
    where: {
      id: { in: unique },
      clientId,
      OR: [taggableShootWhere(), { id: { in: alreadyTaggedIds } }],
    },
  });
  return allowed === unique.length
    ? null
    : "Cancelled and missed shoots can't be tagged";
}

/** Prisma relation value that replaces/sets a task's tagged shoots. */
export function shootConnect(shootIds: string[]) {
  return [...new Set(shootIds)].map((id) => ({ id }));
}
