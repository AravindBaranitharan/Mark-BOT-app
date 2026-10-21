/**
 * Which reels belong to a month, and how many videos are live (server only: uses the database).
 *
 * A reel linked to a monthly topic belongs to that topic's month. Older reels have no topic, so
 * they belong to the month of the furthest date they have (posted, completed, shoot, created),
 * in India time. "Live" is a posting record marked posted, or a reel whose own status is Posted
 * (the status is stored with either capitalisation); a reel already covered by a live posting
 * record is not counted twice.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { LIVE_POSTING_STATUSES } from "@/lib/notifications/live-video-milestone";

const IST_OFFSET_MS = 330 * 60_000;

/** [start, end) of a "YYYY-MM" month in India time, as UTC instants. */
export function istMonthRange(month: string): { start: Date; end: Date } {
  const [y, m] = month.split("-").map(Number);
  return {
    start: new Date(Date.UTC(y, m - 1, 1) - IST_OFFSET_MS),
    end: new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS),
  };
}

/** Prisma filter: the reels of a month (see the file header for the rule). */
export function reelsInMonthWhere(month: string): Prisma.ReelWhereInput {
  const range = { gte: istMonthRange(month).start, lt: istMonthRange(month).end };
  return {
    OR: [
      { clientTopic: { month } },
      {
        clientTopicId: null,
        OR: [
          { postedDate: range },
          { postedDate: null, completedDate: range },
          { postedDate: null, completedDate: null, shootDate: range },
          { postedDate: null, completedDate: null, shootDate: null, createdAt: range },
        ],
      },
    ],
  };
}

/** Live videos per client for a month. Clients with none are absent from the map. */
export async function liveCountsByClient(
  clientIds: string[],
  month: string,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (clientIds.length === 0) return counts;

  const [records, postedReels] = await Promise.all([
    prisma.clientPostingRecord.findMany({
      where: { clientId: { in: clientIds }, videoMonth: month, status: { in: LIVE_POSTING_STATUSES } },
      select: { clientId: true, reelId: true },
    }),
    prisma.reel.findMany({
      where: {
        clientId: { in: clientIds },
        videoStatus: { equals: "posted", mode: "insensitive" },
        ...reelsInMonthWhere(month),
      },
      select: { id: true, clientId: true },
    }),
  ]);

  const covered = new Set<string>();
  for (const r of records) {
    counts.set(r.clientId, (counts.get(r.clientId) ?? 0) + 1);
    if (r.reelId) covered.add(r.reelId);
  }
  for (const r of postedReels) {
    if (!r.clientId || covered.has(r.id)) continue;
    counts.set(r.clientId, (counts.get(r.clientId) ?? 0) + 1);
  }
  return counts;
}
