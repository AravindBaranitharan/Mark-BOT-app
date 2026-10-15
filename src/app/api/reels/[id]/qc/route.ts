import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import { canAccessClientData, canUseBoard } from "@/lib/board/access";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { resolveQcReviewerFunctions } from "@/lib/qc/server";
import {
  QC_DECISIONS,
  QC_FUNCTIONS,
  QC_FUNCTION_LABELS,
  computeQcStatus,
  reviewsSince,
} from "@/lib/qc/status";

type RouteContext = { params: Promise<{ id: string }> };

const decisionSchema = z.object({
  decision: z.enum(QC_DECISIONS),
  note: z.string().trim().max(2000).optional(),
  // Only needed when the caller may record as more than one function
  as: z.enum(QC_FUNCTIONS).optional(),
});

async function loadReel(reelId: string) {
  return prisma.reel.findUnique({
    where: { id: reelId },
    select: {
      id: true,
      topics: true,
      clientId: true,
      shoot: { select: { teamId: true, title: true } },
      client: { select: { teamId: true } },
      videoAsset: { select: { createdAt: true } },
    },
  });
}

async function listReviews(reelId: string) {
  const reviews = await prisma.reelQcReview.findMany({
    where: { reelId },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const reviewers = await prisma.user.findMany({
    where: { id: { in: [...new Set(reviews.map((r) => r.reviewerId))] } },
    select: { id: true, name: true, avatar: true },
  });
  const byId = new Map(reviewers.map((u) => [u.id, u]));
  return reviews.map((r) => ({ ...r, reviewer: byId.get(r.reviewerId) ?? null }));
}

// Status counts only approvals of the current video: replacing the file starts QC over,
// while the full history stays in `reviews`.
function summarise<
  T extends {
    reviewerFunction: string;
    decision: string;
    createdAt: Date | string;
    id: string;
    reviewerId: string;
  },
>(reviews: T[], videoSince: Date | null | undefined) {
  const { status, latest } = computeQcStatus(reviewsSince(reviews, videoSince));
  return { status, latest };
}

// GET - every QC decision on the reel (newest first, with the reviewer's name), the
// overall status, and which functions the caller may record a decision as.
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id: reelId } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");
    if (ctx.isSuperAdmin || !canUseBoard(ctx.role)) return apiError(403, "Insufficient permissions");

    const reel = await loadReel(reelId);
    if (!reel || !(await canAccessClientData(ctx.userId, ctx.role, reel.clientId))) {
      return apiError(404, "Reel not found");
    }

    const [reviews, canReviewAs] = await Promise.all([
      listReviews(reelId),
      resolveQcReviewerFunctions(ctx, reel.client?.teamId ?? null),
    ]);

    return NextResponse.json({
      success: true,
      data: { reviews, ...summarise(reviews, reel.videoAsset?.createdAt), canReviewAs },
    });
  } catch (error) {
    logger.error("Get reel QC error:", error);
    return apiError(500, "Internal server error");
  }
}

// POST - record the caller's decision as the Editing Head or Content Head of the reel's
// client's team. The newest decision per function counts; earlier ones stay as history.
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: reelId } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");
    if (ctx.isSuperAdmin || !canUseBoard(ctx.role)) return apiError(403, "Insufficient permissions");

    const parsed = decisionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return apiError(400, "Invalid request data", { details: parsed.error.issues[0]?.message });
    }
    const { decision, note, as } = parsed.data;
    if (decision === "changes_requested" && !note) {
      return apiError(400, "A note is required when requesting changes");
    }

    const reel = await loadReel(reelId);
    if (!reel || !(await canAccessClientData(ctx.userId, ctx.role, reel.clientId))) {
      return apiError(404, "Reel not found");
    }

    const allowed = await resolveQcReviewerFunctions(ctx, reel.client?.teamId ?? null);
    if (allowed.length === 0) {
      return apiError(
        403,
        "Only the Editing Head or Content Head of this client's team can review this video",
      );
    }
    if (as && !allowed.includes(as)) {
      return apiError(403, `You cannot review as ${QC_FUNCTION_LABELS[as]} for this client`);
    }
    if (!as && allowed.length > 1) {
      return apiError(400, "Choose which role you are reviewing as", {
        details: allowed.join(", "),
      });
    }
    const reviewerFunction = as ?? allowed[0];

    // Two different people must sign off: one person who holds both head titles can't approve both halves
    if (decision === "approved") {
      const existing = await listReviews(reelId);
      const { latest } = computeQcStatus(reviewsSince(existing, reel.videoAsset?.createdAt));
      const other = QC_FUNCTIONS.find((fn) => fn !== reviewerFunction)!;
      const otherLatest = latest[other];
      if (otherLatest?.decision === "approved" && otherLatest.reviewerId === ctx.userId) {
        return apiError(
          409,
          `You already approved this video as the ${QC_FUNCTION_LABELS[other]}. A different person must give the ${QC_FUNCTION_LABELS[reviewerFunction]} approval.`,
        );
      }
    }

    const review = await prisma.reelQcReview.create({
      data: {
        reelId,
        reviewerId: ctx.userId,
        reviewerFunction,
        decision,
        note: note || null,
      },
    });

    const reviews = await listReviews(reelId);
    const summary = summarise(reviews, reel.videoAsset?.createdAt);

    const topicName = reel.topics || "Untitled";
    await createActivityLog({
      userId: ctx.userId,
      action: "qc_review",
      entityType: "reel",
      entityId: reelId,
      description:
        decision === "approved"
          ? `${QC_FUNCTION_LABELS[reviewerFunction]} approved topic "${topicName}" in QC`
          : `${QC_FUNCTION_LABELS[reviewerFunction]} requested changes on topic "${topicName}" in QC`,
      metadata: {
        reelId,
        topic: topicName,
        shootTitle: reel.shoot?.title,
        reviewerFunction,
        decision,
        note: note || null,
        qcStatus: summary.status,
      },
      teamId: reel.client?.teamId || reel.shoot?.teamId || undefined,
    });

    return NextResponse.json(
      { success: true, data: { review, reviews, ...summary } },
      { status: 201 },
    );
  } catch (error) {
    logger.error("Record reel QC error:", error);
    return apiError(500, "Internal server error");
  }
}
