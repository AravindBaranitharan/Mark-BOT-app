import { prisma } from "@/lib/db";

/**
 * Check that every topic id belongs to this client (prisma is already scoped to
 * the caller's organization). Returns an error message, or null when OK.
 * Duplicate ids are ignored.
 */
export async function checkTopicsBelongToClient(
  clientId: string,
  topicIds: string[],
): Promise<string | null> {
  const unique = [...new Set(topicIds)];
  if (unique.length === 0) return null;

  const found = await prisma.clientTopic.count({
    where: { id: { in: unique }, clientId },
  });
  return found === unique.length
    ? null
    : "One or more topics don't belong to this client";
}

/** Prisma relation value that connects/sets a task's tagged topics. */
export function topicConnect(topicIds: string[]) {
  return [...new Set(topicIds)].map((id) => ({ id }));
}
