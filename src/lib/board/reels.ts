import { prisma } from "@/lib/db";

/**
 * Check that every reel id belongs to this client (prisma is already scoped to
 * the caller's organization). Returns an error message, or null when OK.
 * Duplicate ids are ignored.
 */
export async function checkReelsBelongToClient(
  clientId: string,
  reelIds: string[],
): Promise<string | null> {
  const unique = [...new Set(reelIds)];
  if (unique.length === 0) return null;

  const found = await prisma.reel.count({
    where: { id: { in: unique }, clientId },
  });
  return found === unique.length
    ? null
    : "One or more reels don't belong to this client";
}

/** Prisma relation value that connects/sets a task's tagged reels. */
export function reelConnect(reelIds: string[]) {
  return [...new Set(reelIds)].map((id) => ({ id }));
}
