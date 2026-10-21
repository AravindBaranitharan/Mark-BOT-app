/**
 * Keeps ClientTopic.status in step with the topic's reels (see status-sync.ts).
 * Takes the Prisma client as a parameter so the database extension can use it without a cycle.
 */
import type { PrismaClient } from "@prisma/client";
import { topicStatusFromReels } from "./status-sync";

const reelSelect = {
  id: true,
  clientTopicId: true,
  videoStatus: true,
  completedDate: true,
  deliveredDate: true,
  videoAssetId: true,
  videoAsset: { select: { createdAt: true } },
  qcReviews: {
    select: { id: true, reviewerId: true, reviewerFunction: true, decision: true, createdAt: true },
  },
  shoot: { select: { status: true } },
} as const;

/** Recompute the status of these topics from their reels. Never throws. Returns how many changed. */
export async function syncTopicStatuses(
  db: PrismaClient,
  topicIds: Iterable<string | null | undefined>,
): Promise<number> {
  const ids = Array.from(new Set(Array.from(topicIds).filter((id): id is string => !!id)));
  if (ids.length === 0) return 0;
  try {
    const topics = await db.clientTopic.findMany({
      where: { id: { in: ids } },
      select: { id: true, status: true, reels: { select: reelSelect } },
    });
    let changed = 0;
    for (const topic of topics) {
      const next = topicStatusFromReels(
        topic.status,
        topic.reels.map((r) => ({
          id: r.id,
          clientTopicId: r.clientTopicId,
          videoStatus: r.videoStatus,
          completedDate: r.completedDate,
          deliveredDate: r.deliveredDate,
          videoUploadedAt: r.videoAsset?.createdAt ?? null,
          qcReviews: r.qcReviews,
          hasVideo: !!r.videoAssetId,
          shootCompleted: (r.shoot?.status ?? "").toLowerCase() === "completed",
        })),
      );
      if (next) {
        await db.clientTopic.update({ where: { id: topic.id }, data: { status: next } });
        changed++;
      }
    }
    return changed;
  } catch (error) {
    console.error("Topic status sync failed:", error);
    return 0;
  }
}
