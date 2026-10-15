import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { resolveWorkFunctions, isManagementRole } from "./resolve";
import type { WorkFunction } from "./constants";

/**
 * Work functions held by a user, optionally limited to one team (for team-scoped checks
 * such as "is a script writer on this client's team"). `teamId: null` means "this client
 * has no team" and yields no functions.
 */
export async function getWorkFunctions(
  userId: string,
  opts: { teamId?: string | null } = {},
): Promise<Set<WorkFunction>> {
  if (opts.teamId === null) return new Set();
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    select: {
      position: true,
      teamMemberships: {
        where: opts.teamId ? { teamId: opts.teamId } : undefined,
        select: { title: true },
      },
    },
  });
  if (!user) return new Set();
  // The staff position is a company-wide label, so it only counts when no team is asked about
  return resolveWorkFunctions(user.teamMemberships, opts.teamId ? null : user.position);
}

/**
 * True when the caller may act in `fn`'s queue: a Director / Project Manager always,
 * otherwise only someone holding that function (on `teamId` when given).
 */
export async function canActAs(
  caller: { userId: string; role: UserRole | string },
  fn: WorkFunction,
  opts: { teamId?: string | null } = {},
): Promise<boolean> {
  if (isManagementRole(caller.role)) return true;
  return (await getWorkFunctions(caller.userId, opts)).has(fn);
}
