import { prisma } from "@/lib/db";
import { clientIdFilter, type RequestScope } from "./_scope";

export const UPLOADS_RECENT_DAYS = 7;

export function topicScopeFilter(scope: RequestScope) {
  return scope.clientIds === null
    ? {}
    : { shoot: { clientId: { in: scope.clientIds } } };
}

/**
 * Badge counts. approvals / reschedules / comments are "needs action" counts;
 * uploads has no seen-state so it counts files received in the last few days.
 */
export async function getRequestCounts(scope: RequestScope) {
  const cf = clientIdFilter(scope);
  const since = new Date(Date.now() - UPLOADS_RECENT_DAYS * 86400000);

  const [reschedules, reels, scripts, topics, commentReels, uploads] =
    await Promise.all([
      prisma.shootRescheduleRequest.count({
        where: { status: "pending", shoot: { status: "scheduled" }, ...cf },
      }),
      prisma.reel.count({
        where: { clientApprovalStatus: "changes_requested", ...cf },
      }),
      prisma.script.count({
        where: {
          clientApprovalStatus: "changes_requested",
          sharedWithClientAt: { not: null },
          ...cf,
        },
      }),
      prisma.topic.count({
        where: {
          clientApprovalStatus: "changes_requested",
          ...topicScopeFilter(scope),
        },
      }),
      prisma.contentComment.findMany({
        where: {
          isClientComment: true,
          staffSeenAt: null,
          reel: cf,
        },
        select: { reelId: true },
        distinct: ["reelId"],
        take: 500,
      }),
      prisma.asset.count({
        where: { clientCategory: { not: null }, createdAt: { gte: since }, ...cf },
      }),
    ]);

  return {
    reschedules,
    approvals: reels + scripts + topics,
    comments: commentReels.length,
    uploads,
  };
}
