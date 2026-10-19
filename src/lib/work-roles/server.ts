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
  opts: { teamId?: string | null; teamIds?: string[] } = {},
): Promise<Set<WorkFunction>> {
  if (opts.teamId === null || (opts.teamIds && opts.teamIds.length === 0)) return new Set();
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    select: {
      teamMemberships: {
        where: opts.teamIds ? { teamId: { in: opts.teamIds } } : opts.teamId ? { teamId: opts.teamId } : undefined,
        select: { title: true },
      },
    },
  });
  if (!user) return new Set();
  // Team titles only: they are set by Directors / Project Managers for the privileged jobs,
  // whereas the staff position is free text that more people can edit
  return resolveWorkFunctions(user.teamMemberships);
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
