import { Prisma, type PrismaClient } from "@prisma/client";
import { syncTopicStatuses } from "@/lib/client-topics/status-sync-server";

/**
 * After a reel is written (or a QC review added), the topic it belongs to takes the status of its
 * furthest reel. Done here, on the client, so every route that touches reels keeps topics in step.
 *
 * Reels written inside an interactive transaction are read before the transaction commits, so a
 * route that writes reels in a transaction also calls syncTopicStatuses itself afterwards.
 */
export function topicStatusExtension(base: PrismaClient) {
  const topicIdsOf = async (where: Prisma.ReelWhereInput | undefined) => {
    const rows = await base.reel.findMany({ where, select: { clientTopicId: true } });
    return rows.map((r) => r.clientTopicId);
  };
  // Only these fields decide a topic's stage. A write that leaves them as they were (renaming a
  // reel, picking an editor, re-saving a table row) must not undo a status someone set by hand.
  const stageFields = {
    clientTopicId: true,
    videoStatus: true,
    completedDate: true,
    deliveredDate: true,
    videoAssetId: true,
    shootId: true,
  } as const;
  const snapshot = async (where: unknown) =>
    base.reel.findUnique({ where: where as Prisma.ReelWhereUniqueInput, select: stageFields });
  const sameStage = (
    a: Awaited<ReturnType<typeof snapshot>>,
    b: Awaited<ReturnType<typeof snapshot>>,
  ) =>
    !!a &&
    !!b &&
    a.clientTopicId === b.clientTopicId &&
    a.videoStatus === b.videoStatus &&
    a.videoAssetId === b.videoAssetId &&
    a.shootId === b.shootId &&
    a.completedDate?.getTime() === b.completedDate?.getTime() &&
    a.deliveredDate?.getTime() === b.deliveredDate?.getTime();
  const topicOfReel = async (where: unknown) => (await snapshot(where))?.clientTopicId;
  const newTopicOf = (data: unknown): string | null | undefined =>
    (data as { clientTopicId?: string | null } | undefined)?.clientTopicId;

  return Prisma.defineExtension({
    name: "topic-status-sync",
    query: {
      reel: {
        async create({ args, query }) {
          const result = await query(args);
          // `select` on the caller's query may leave the topic id out of the result
          await syncTopicStatuses(base, [result.clientTopicId ?? newTopicOf(args.data)]);
          return result;
        },
        async update({ args, query }) {
          // A reel moved to another topic changes both
          const before = await snapshot(args.where);
          const result = await query(args);
          const after = await snapshot(args.where);
          if (!sameStage(before, after)) {
            await syncTopicStatuses(base, [before?.clientTopicId, after?.clientTopicId]);
          }
          return result;
        },
        async updateMany({ args, query }) {
          const touchesStage = Object.keys((args.data ?? {}) as object).some((k) => k in stageFields);
          if (!touchesStage) return query(args);
          const before = await topicIdsOf(args.where);
          const result = await query(args);
          await syncTopicStatuses(base, [...before, newTopicOf(args.data)]);
          return result;
        },
        async delete({ args, query }) {
          const before = await topicOfReel(args.where);
          const result = await query(args);
          await syncTopicStatuses(base, [before]);
          return result;
        },
        async deleteMany({ args, query }) {
          const before = await topicIdsOf(args.where);
          const result = await query(args);
          await syncTopicStatuses(base, before);
          return result;
        },
      },
      reelQcReview: {
        async create({ args, query }) {
          const result = await query(args);
          const reel = await base.reel.findUnique({ where: { id: result.reelId }, select: { clientTopicId: true } });
          await syncTopicStatuses(base, [reel?.clientTopicId]);
          return result;
        },
      },
    },
  });
}
