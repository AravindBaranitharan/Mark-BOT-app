import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { notifyClient } from "@/lib/notifications/notify";
import {
  getCachedReels,
  cacheReels,
  invalidateReelCache,
} from "@/lib/cache/reels";
import { invalidateShootCache } from "@/lib/cache/shoots";
import { QC_GATE_MESSAGE, isQcGatedStatus } from "@/lib/qc/gate";
import { loadQcGateBlocks } from "@/lib/qc/server";
import { editorChanged } from "@/lib/reel-editor/rules";
import { resolveEditorUpdate } from "@/lib/reel-editor/rules";
import {
  afterReelEditorAssigned,
  afterReelEditorCleared,
  resolveReelEditor,
} from "@/lib/reel-editor/server";
import { syncEditTaskFromReelStatus } from "@/lib/board/status-sync-server";
import { removeEditTasksForReels } from "@/lib/board/auto-tasks";
import {
  CLIENT_APPROVAL_RESET,
  isClientReviewStatus,
  shouldResetClientApproval,
} from "@/lib/board/status-sync";

const VIDEO_STATUS_VALUES = [
  "not_started",
  "in_editing",
  "stashed",
  "in_qc",
  "completed",
  "posted",
] as const;

const videoStatusEnum = z.enum(VIDEO_STATUS_VALUES);

const createReelSchema = z.object({
  shootId: z.string(),
  shootDate: z.string().optional(),
  topics: z.string(), // Allow empty string if other fields are filled
  writersName: z.string().optional(),
  videoEditor: z.string().optional(),
  videoEditorId: z.string().min(1).nullable().optional(), // the assigned editor (a staff user)
  videoStatus: videoStatusEnum.optional(),
  completedDate: z.string().optional(),
  qc: z.string().optional(),
  deliveredDate: z.string().optional(),
  postedBy: z.string().optional(),
  postedDate: z.string().optional(),
  link: z.string().optional(),
  clientTopicId: z.string().optional(), // monthly client topic this reel is produced for
});

const updateReelSchema = z.object({
  id: z.string(),
  shootDate: z.string().optional(),
  topics: z.string().optional(),
  writersName: z.string().optional(),
  videoEditor: z.string().optional(),
  videoEditorId: z.string().min(1).nullable().optional(), // null clears the assigned editor
  videoStatus: videoStatusEnum.optional(),
  completedDate: z.string().optional(),
  qc: z.string().optional(),
  deliveredDate: z.string().optional(),
  postedBy: z.string().optional(),
  postedDate: z.string().optional(),
  link: z.string().nullable().optional(), // Allow null to clear the field
  displayOrder: z.number().optional(),
});

const statusLabelMap: Record<string, string> = {
  not_started: "Not Started",
  in_editing: "In Editing",
  stashed: "Stashed",
  in_qc: "In QC",
  completed: "Completed",
  posted: "Posted",
};

const getStatusLabel = (status?: string | null) =>
  status ? statusLabelMap[status] || status : "Not set";

/** Tell the client a video is ready for review. Never throws. */
async function notifyClientReelReady(reel: {
  id: string;
  clientId: string | null;
  topics?: string | null;
}) {
  if (!reel.clientId) return;
  try {
    const topic = reel.topics?.trim();
    await notifyClient(reel.clientId, {
      type: "APPROVAL_REQUESTED",
      title: "Video ready for review",
      message: topic
        ? `"${topic}" is ready for your review.`
        : "A new video is ready for your review.",
      link: `/client-portal/content/${reel.id}`,
    });
  } catch (error) {
    logger.error("Failed to notify client about reel ready:", error);
  }
}

/**
 * Adding a reel to a shoot means editing work has started, so move (or
 * create) that shoot's "editing" pipeline stage to in_progress. Mirrors the
 * single-in-progress-stage invariant enforced by the manual stage PATCH
 * endpoint (src/app/api/shoots/[id]/stages/[stageId]/route.ts). Never
 * completed/blocked stages are downgraded, and a stage already in_progress
 * is left alone. Never throws — this is a side effect, not the main action.
 */
async function advanceEditingStageOnReelCreate(shootId: string) {
  try {
    const existing = await prisma.shootStage.findFirst({
      where: { shootId, stage: "editing" },
    });

    if (existing) {
      if (existing.status !== "not_started") return;
      await prisma.$transaction([
        prisma.shootStage.updateMany({
          where: { shootId, id: { not: existing.id }, status: "in_progress" },
          data: { status: "not_started", completedAt: null },
        }),
        prisma.shootStage.update({
          where: { id: existing.id },
          data: { status: "in_progress", completedAt: null },
        }),
      ]);
      return;
    }

    await prisma.$transaction([
      prisma.shootStage.updateMany({
        where: { shootId, status: "in_progress" },
        data: { status: "not_started", completedAt: null },
      }),
      prisma.shootStage.create({
        data: {
          shootId,
          stage: "editing",
          status: "in_progress",
          dueDate: new Date(),
        },
      }),
    ]);
  } catch (error) {
    logger.error("Failed to advance editing stage on reel create:", error);
  }
}

async function syncClientInventory(clientId: string) {
  const stashedCount = await prisma.reel.count({
    where: {
      clientId,
      videoStatus: {
        equals: "stashed",
        mode: "insensitive",
      },
    },
  });

  await prisma.client.update({
    where: { id: clientId },
    data: {
      inventoryVideos: stashedCount,
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "CREATE_REEL");
    if (permError) return permError;

    const body = await request.json();
    const { reels, shootId, teamId: requestTeamId } = body;

    if (!Array.isArray(reels) || !shootId) {
      return NextResponse.json(
        { error: "Invalid request data" },
        { status: 400 },
      );
    }

    // Validate all reels
    const validatedReels = reels.map((reel) => createReelSchema.parse(reel));

    // Fetch the shoot to get clientId and teamId
    const shoot = await prisma.shoot.findUnique({
      where: { id: shootId },
      select: { clientId: true, teamId: true, title: true },
    });

    // Use teamId from request if provided, otherwise fall back to shoot.teamId
    // Ensure it's a string (not undefined) for proper filtering
    const logTeamId = requestTeamId || shoot?.teamId || null;

    if (!shoot || !shoot.clientId) {
      return NextResponse.json(
        { error: "Shoot not found or missing client information" },
        { status: 400 },
      );
    }

    // A reel can only be tied to a topic of the shoot's own client
    const clientTopicIds = [
      ...new Set(validatedReels.map((r) => r.clientTopicId).filter(Boolean)),
    ] as string[];
    if (clientTopicIds.length > 0) {
      const ownedTopics = await prisma.clientTopic.count({
        where: { id: { in: clientTopicIds }, clientId: shoot.clientId },
      });
      if (ownedTopics !== clientTopicIds.length) {
        return NextResponse.json(
          { error: "Topic not found for this client" },
          { status: 400 },
        );
      }
    }

    // A reel made for a monthly topic can't be created already finished: it has had no QC yet
    if (validatedReels.some((r) => r.clientTopicId && isQcGatedStatus(r.videoStatus))) {
      return NextResponse.json(
        { success: false, error: QC_GATE_MESSAGE, code: "QC_REQUIRED" },
        { status: 409 },
      );
    }

    // An assigned editor must be an active member of this organization's staff who is on the
    // client's team or holds an editor role. Their name is kept in the legacy text column.
    const editorNames = new Map<string, string>();
    for (const editorId of new Set(
      validatedReels.map((r) => r.videoEditorId).filter((id): id is string => !!id),
    )) {
      const check = await resolveReelEditor(editorId, shoot.clientId);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      editorNames.set(editorId, check.name as string);
    }

    // Create reels in database
    const createdReels = await Promise.all(
      validatedReels.map(async (reel) => {
        const normalizedStatus = reel.videoStatus || "not_started";
        const postedDateValue =
          normalizedStatus === "posted" && !reel.postedDate
            ? new Date()
            : reel.postedDate
              ? new Date(reel.postedDate)
              : null;
        return await prisma.reel.create({
          data: {
            shootId,
            clientId: shoot.clientId, // Set clientId from shoot
            shootDate: reel.shootDate ? new Date(reel.shootDate) : null,
            topics: reel.topics,
            writersName: reel.writersName || null,
            videoEditor: reel.videoEditorId
              ? editorNames.get(reel.videoEditorId) || null
              : reel.videoEditor || null,
            videoEditorId: reel.videoEditorId || null,
            videoStatus: normalizedStatus,
            completedDate: reel.completedDate
              ? new Date(reel.completedDate)
              : null,
            qc: reel.qc || null,
            deliveredDate: reel.deliveredDate
              ? new Date(reel.deliveredDate)
              : null,
            postedBy: reel.postedBy || null,
            postedDate: postedDateValue,
            link: reel.link || null,
            clientTopicId: reel.clientTopicId || null,
          },
        });
      }),
    );

    // Log the activity with contextual description - log each topic creation separately
    if (createdReels.length > 0) {
      // Log each topic creation separately for better tracking
      for (const reel of createdReels) {
        const topicName = reel.topics || "New topic";
        const description = `Topic "${topicName}" created for shoot "${
          shoot?.title || shootId
        }"`;

        const logResult = await createActivityLog({
          userId: session.user.id,
          action: "created",
          entityType: "reel",
          entityId: reel.id,
          description,
          metadata: {
            reelId: reel.id,
            shootId,
            shootTitle: shoot?.title,
            topic: topicName,
            writersName: reel.writersName,
            videoEditor: reel.videoEditor,
            videoEditorId: reel.videoEditorId,
            videoStatus: getStatusLabel(reel.videoStatus || undefined),
          },
          newValues: {
            topics: reel.topics,
            shootId: reel.shootId,
            clientId: reel.clientId,
            writersName: reel.writersName,
            videoEditor: reel.videoEditor,
            videoStatus: reel.videoStatus,
          },
          teamId: logTeamId,
        });

        console.log("📝 Created reel log:", {
          reelId: reel.id,
          topic: topicName,
          teamId: logTeamId,
          shootTeamId: shoot?.teamId,
          requestTeamId,
          logCreated: !!logResult,
        });
      }
    }

    await syncClientInventory(shoot.clientId);

    await invalidateReelCache(shoot.clientId, shootId);

    // A reel created with an editor gets its edit task, and the editor is told
    for (const reel of createdReels) {
      if (reel.videoEditorId) {
        await afterReelEditorAssigned(reel, reel.videoEditorId, session.user.id);
      }
    }

    await advanceEditingStageOnReelCreate(shootId);
    try {
      await invalidateShootCache(undefined, shootId);
      await publish(`shoots:${shootId}`, {
        type: "stages_updated",
        shootId,
      });
    } catch (error) {
      logger.error("Failed to publish stage update after reel create:", error);
    }

    // Reels created directly in a review-ready status are ready for the client
    for (const reel of createdReels) {
      if (isClientReviewStatus(reel.videoStatus)) {
        await notifyClientReelReady(reel);
      }
    }

    // Publish events for SSE
    try {
      for (const reel of createdReels) {
        await publish("reels:created", {
          reel,
          userId: session.user.id,
        });
        if (reel.clientId) {
          await publish(`reels:client:${reel.clientId}`, {
            reel,
            action: "created",
            userId: session.user.id,
          });
        }
        if (reel.shootId) {
          await publish(`reels:shoot:${reel.shootId}`, {
            reel,
            action: "created",
            userId: session.user.id,
          });
        }
      }
    } catch (error) {
      logger.error("Failed to publish reel created events:", error);
    }

    return NextResponse.json({
      success: true,
      data: createdReels,
    });
  } catch (error) {
    logger.error("Error creating reels:", error);
    return NextResponse.json(
      { error: "Failed to create reels" },
      { status: 500 },
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "UPDATE_REEL");
    if (permError) return permError;

    const body = await request.json();
    const { reels, teamId: requestTeamId } = body;

    if (!Array.isArray(reels)) {
      return NextResponse.json(
        { error: "Invalid request data" },
        { status: 400 },
      );
    }

    // Group updates by reel ID to handle multiple field updates for the same reel
    const updatesByReel: Record<string, any> = {};

    reels.forEach((reel) => {
      const validatedReel = updateReelSchema.parse(reel);
      const reelId = validatedReel.id;

      if (!updatesByReel[reelId]) {
        updatesByReel[reelId] = { id: reelId };
      }

      // Only include fields that are explicitly provided (not undefined)
      if (validatedReel.shootDate !== undefined) {
        updatesByReel[reelId].shootDate = validatedReel.shootDate
          ? new Date(validatedReel.shootDate)
          : null;
      }
      if (validatedReel.topics !== undefined) {
        updatesByReel[reelId].topics = validatedReel.topics;
      }
      if (validatedReel.writersName !== undefined) {
        updatesByReel[reelId].writersName = validatedReel.writersName;
      }
      // An id is the real assignment (its name text is filled in below once the user is
      // validated); null clears it but keeps any free text sent with it; free text alone
      // (e.g. "Freelancer") replaces any assigned user.
      const editorUpdate = resolveEditorUpdate(validatedReel);
      if (editorUpdate.videoEditorId !== undefined) {
        updatesByReel[reelId].videoEditorId = editorUpdate.videoEditorId;
      }
      if (editorUpdate.videoEditor !== undefined) {
        updatesByReel[reelId].videoEditor = editorUpdate.videoEditor;
      }
      if (validatedReel.videoStatus !== undefined) {
        updatesByReel[reelId].videoStatus = validatedReel.videoStatus;
      }
      if (validatedReel.completedDate !== undefined) {
        updatesByReel[reelId].completedDate = validatedReel.completedDate
          ? new Date(validatedReel.completedDate)
          : null;
      }
      if (validatedReel.qc !== undefined) {
        updatesByReel[reelId].qc = validatedReel.qc;
      }
      if (validatedReel.deliveredDate !== undefined) {
        updatesByReel[reelId].deliveredDate = validatedReel.deliveredDate
          ? new Date(validatedReel.deliveredDate)
          : null;
      }
      if (validatedReel.postedBy !== undefined) {
        updatesByReel[reelId].postedBy = validatedReel.postedBy;
      }
      if (validatedReel.postedDate !== undefined) {
        updatesByReel[reelId].postedDate = validatedReel.postedDate
          ? new Date(validatedReel.postedDate)
          : null;
      }
      if (validatedReel.link !== undefined) {
        // Allow null to clear the field, empty string becomes null
        updatesByReel[reelId].link =
          validatedReel.link === "" ? null : validatedReel.link;
      }
      if (validatedReel.displayOrder !== undefined) {
        updatesByReel[reelId].displayOrder = validatedReel.displayOrder;
      }
    });

    // Get existing reel data BEFORE updates for logging
    const reelIdsToUpdate = Object.keys(updatesByReel);
    const existingReelsData = await Promise.all(
      reelIdsToUpdate.map(async (reelId) => {
        const existing = await prisma.reel.findUnique({
          where: { id: reelId },
          select: {
            topics: true,
            videoStatus: true,
            videoEditor: true,
            videoEditorId: true,
            writersName: true,
            shootId: true,
            clientId: true,
            postedDate: true,
            link: true,
            clientApprovalStatus: true,
            clientTopicId: true,
          },
        });
        return { reelId, data: existing };
      }),
    );

    // Topic-driven reels cannot be finished until both heads passed QC (legacy reels are not gated)
    const qcBlocked = await loadQcGateBlocks(
      existingReelsData.map(({ reelId, data }) => ({
        reelId,
        clientTopicId: data?.clientTopicId,
        currentStatus: data?.videoStatus,
        nextStatus: updatesByReel[reelId]?.videoStatus,
      })),
    );
    if (qcBlocked.length > 0) {
      return NextResponse.json(
        { error: QC_GATE_MESSAGE, code: "QC_REQUIRED", reelIds: qcBlocked },
        { status: 409 },
      );
    }

    // A newly assigned editor must be an active member of this organization's staff who is on
    // the reel's client team or holds an editor role. Their name goes into the legacy text column.
    for (const { reelId, data: existing } of existingReelsData) {
      const editorId = updatesByReel[reelId]?.videoEditorId;
      if (editorId === undefined) continue;
      if (editorId === null) continue; // cleared: the text column was set when the request was read
      if (!existing) continue; // unknown reel: the update below fails as it always has
      if (editorId === existing.videoEditorId && existing.videoEditor) {
        updatesByReel[reelId].videoEditor = existing.videoEditor; // unchanged
        continue;
      }
      const check = await resolveReelEditor(editorId, existing.clientId);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      updatesByReel[reelId].videoEditor = check.name ?? null;
    }

    // Get shoot info for all reels
    const shootIds = [
      ...new Set(existingReelsData.map((r) => r.data?.shootId).filter(Boolean)),
    ];
    const shoots = await Promise.all(
      shootIds.map(async (shootId) => {
        const shoot = await prisma.shoot.findUnique({
          where: { id: shootId! },
          select: { id: true, teamId: true, title: true },
        });
        return { shootId, shoot };
      }),
    );
    const shootsMap = new Map(shoots.map((s) => [s.shootId, s.shoot]));

    // Update reels in database
    const existingDataMap = new Map(
      existingReelsData.map(({ reelId, data }) => [reelId, data]),
    );

    const resetApprovalReelIds = new Set<string>();
    const updatesArray = Object.values(updatesByReel).map((updateData: any) => {
      if (
        updateData.videoStatus === "posted" &&
        updateData.postedDate === undefined
      ) {
        const existing = existingDataMap.get(updateData.id);
        if (!existing?.postedDate) {
          updateData.postedDate = new Date();
        }
      }

      // The client had asked for changes and the reel is now back with them for
      // review (moved into a review status, or the video link changed): reset
      // approval so they are asked again. Intermediate moves such as
      // in_editing keep the client's note so the editor can still read it.
      const existing = existingDataMap.get(updateData.id);
      if (existing && shouldResetClientApproval(existing, updateData)) {
        Object.assign(updateData, CLIENT_APPROVAL_RESET);
        resetApprovalReelIds.add(updateData.id);
      }
      return updateData;
    });

    const updatedReels = await Promise.all(
      updatesArray.map(async (updateData: any) => {
        const { id, ...data } = updateData;
        return await prisma.reel.update({
          where: { id },
          data,
        });
      }),
    );

    // Log the activity with contextual description - log each topic update separately
    if (updatedReels.length > 0) {
      for (const updatedReel of updatedReels) {
        const existingReelData = existingReelsData.find(
          (r) => r.reelId === updatedReel.id,
        )?.data;
        const shootId = existingReelData?.shootId;
        const reelShoot = shootId ? shootsMap.get(shootId) : null;

        const topicName =
          updatedReel.topics || existingReelData?.topics || "Unknown topic";
        let description = "";

        // Determine what changed for better description
        if (updatedReel.topics !== existingReelData?.topics) {
          const oldTopic = existingReelData?.topics || "No topic";
          const newTopic = updatedReel.topics || "No topic";
          description = `Topic edited from "${oldTopic}" to "${newTopic}" for shoot "${
            reelShoot?.title || "Unknown"
          }"`;
        } else if (updatedReel.videoStatus !== existingReelData?.videoStatus) {
          description = `Video status changed to "${getStatusLabel(
            updatedReel.videoStatus,
          )}" for topic "${topicName}" in shoot "${
            reelShoot?.title || "Unknown"
          }"`;
        } else if (updatedReel.videoEditor !== existingReelData?.videoEditor) {
          const editorName = updatedReel.videoEditor || "Unassigned";
          description = `Video editor set to "${editorName}" for topic "${topicName}" in shoot "${
            reelShoot?.title || "Unknown"
          }"`;
        } else if (updatedReel.writersName !== existingReelData?.writersName) {
          const writerName = updatedReel.writersName || "Unassigned";
          description = `Writer set to "${writerName}" for topic "${topicName}" in shoot "${
            reelShoot?.title || "Unknown"
          }"`;
        } else {
          description = `Topic "${topicName}" updated in shoot "${
            reelShoot?.title || "Unknown"
          }"`;
        }

        await createActivityLog({
          userId: session.user.id,
          action: "updated",
          entityType: "reel",
          entityId: updatedReel.id,
          description,
          metadata: {
            reelId: updatedReel.id,
            shootTitle: reelShoot?.title,
            topic: topicName,
          },
          oldValues: {
            topics: existingReelData?.topics,
            videoStatus: getStatusLabel(existingReelData?.videoStatus),
            videoEditor: existingReelData?.videoEditor,
            writersName: existingReelData?.writersName,
          },
          newValues: {
            topics: updatedReel.topics,
            videoStatus: getStatusLabel(updatedReel.videoStatus),
            videoEditor: updatedReel.videoEditor,
            writersName: updatedReel.writersName,
          },
          teamId: requestTeamId || reelShoot?.teamId || null,
        });
      }
    }

    const affectedClientIds = Array.from(
      new Set(
        updatedReels
          .map((reel) => reel.clientId)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    await Promise.all(
      affectedClientIds.map((clientId) => syncClientInventory(clientId)),
    );

    for (const reel of updatedReels) {
      await invalidateReelCache(reel.clientId, reel.shootId);
    }

    // A reel whose editor changed gets its edit task (which tells the new editor); one whose
    // editor was cleared takes the old editor off the card
    for (const reel of updatedReels) {
      const previousEditorId = existingDataMap.get(reel.id)?.videoEditorId;
      if (!editorChanged(previousEditorId, reel.videoEditorId)) continue;
      if (reel.videoEditorId) {
        await afterReelEditorAssigned(reel, reel.videoEditorId, session.user.id);
      } else {
        await afterReelEditorCleared(reel);
      }
    }

    // A reel whose status changed finishes or reopens its "Edit: ..." task.
    // Best-effort and never throws, so it can not fail the update.
    for (const reel of updatedReels) {
      if (existingDataMap.get(reel.id)?.videoStatus === reel.videoStatus) continue;
      await syncEditTaskFromReelStatus({
        reelId: reel.id,
        clientId: reel.clientId,
        videoStatus: reel.videoStatus,
        userId: session.user.id,
      });
    }

    // Notify the client when a video newly becomes ready for review (only on
    // a status transition, or when their earlier change request was reset)
    for (const reel of updatedReels) {
      if (!isClientReviewStatus(reel.videoStatus)) continue;
      const previousStatus = existingDataMap.get(reel.id)?.videoStatus;
      // Notify on the first move into review (not between review statuses,
      // e.g. in_qc -> stashed) and never for a reel the client already approved.
      const newlyInReview =
        !isClientReviewStatus(previousStatus) &&
        previousStatus !== reel.videoStatus &&
        reel.clientApprovalStatus !== "approved";
      if (newlyInReview || resetApprovalReelIds.has(reel.id)) {
        await notifyClientReelReady(reel);
      }
    }

    // Publish events for SSE
    try {
      for (const reel of updatedReels) {
        await publish("reels:updated", {
          reel,
          userId: session.user.id,
        });
        if (reel.clientId) {
          await publish(`reels:client:${reel.clientId}`, {
            reel,
            action: "updated",
            userId: session.user.id,
          });
        }
        if (reel.shootId) {
          await publish(`reels:shoot:${reel.shootId}`, {
            reel,
            action: "updated",
            userId: session.user.id,
          });
        }
      }
    } catch (error) {
      logger.error("Failed to publish reel updated events:", error);
    }

    return NextResponse.json({
      success: true,
      data: updatedReels,
    });
  } catch (error) {
    logger.error("Error updating reels:", error);
    return NextResponse.json(
      { error: "Failed to update reels" },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "DELETE_REEL");
    if (permError) return permError;

    const body = await request.json();
    const { reelIds } = body;

    if (!Array.isArray(reelIds) || reelIds.length === 0) {
      return NextResponse.json(
        { error: "Invalid request data" },
        { status: 400 },
      );
    }

    // Get reel info before deletion for logging
    const reelsToDelete = await prisma.reel.findMany({
      where: {
        id: {
          in: reelIds,
        },
      },
      include: {
        shoot: {
          select: {
            teamId: true,
            title: true,
          },
        },
      },
    });

    // Get client and shoot IDs before deletion for event publishing
    const clientIds = Array.from(
      new Set(reelsToDelete.map((r) => r.clientId).filter(Boolean)),
    );
    const shootIds = Array.from(
      new Set(reelsToDelete.map((r) => r.shootId).filter(Boolean)),
    );

    // Delete reels from database
    await prisma.reel.deleteMany({
      where: {
        id: {
          in: reelIds,
        },
      },
    });

    // Log the activity - log each topic deletion separately
    if (reelsToDelete.length > 0) {
      for (const reel of reelsToDelete) {
        const topicName = reel.topics || "Unknown topic";
        const shoot = reel.shoot;
        const description = `Topic "${topicName}" deleted from shoot "${
          shoot?.title || "Unknown"
        }"`;

        await createActivityLog({
          userId: session.user.id,
          action: "deleted",
          entityType: "reel",
          entityId: reel.id,
          description,
          metadata: {
            reelId: reel.id,
            shootTitle: shoot?.title,
            topic: topicName,
            videoStatus: getStatusLabel(reel.videoStatus),
            videoEditor: reel.videoEditor,
          },
          oldValues: {
            topics: reel.topics,
            videoStatus: reel.videoStatus,
            videoEditor: reel.videoEditor,
            writersName: reel.writersName,
          },
          teamId: shoot?.teamId || undefined,
        });
      }
    }

    const affectedClientIds = Array.from(
      new Set(
        reelsToDelete
          .map((reel) => reel.clientId)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    await Promise.all(
      affectedClientIds.map((clientId) => syncClientInventory(clientId)),
    );

    for (const reel of reelsToDelete) {
      await invalidateReelCache(reel.clientId, reel.shootId);
    }

    // Their still-open "Edit: ..." cards go with them (best-effort, never throws)
    await removeEditTasksForReels(reelsToDelete);

    // Publish events for SSE
    try {
      for (const reel of reelsToDelete) {
        await publish("reels:deleted", {
          reelId: reel.id,
          reel: reel, // Include full reel data for components that need it
          userId: session.user.id,
        });
        if (reel.clientId) {
          await publish(`reels:client:${reel.clientId}`, {
            reelId: reel.id,
            reel,
            action: "deleted",
            userId: session.user.id,
          });
        }
        if (reel.shootId) {
          await publish(`reels:shoot:${reel.shootId}`, {
            reelId: reel.id,
            reel,
            action: "deleted",
            userId: session.user.id,
          });
        }
      }
    } catch (error) {
      logger.error("Failed to publish reel deleted events:", error);
    }

    return NextResponse.json({
      success: true,
      message: "Reels deleted successfully",
    });
  } catch (error) {
    logger.error("Error deleting reels:", error);
    return NextResponse.json(
      { error: "Failed to delete reels" },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const shootId = searchParams.get("shootId");

    if (!shootId) {
      return NextResponse.json(
        { error: "Shoot ID is required" },
        { status: 400 },
      );
    }

    // Portal users see the editor's name only, never the staff user behind it
    const forCaller = <T extends Record<string, any>>(rows: T[]) =>
      session.user.role === "CLIENT"
        ? rows.map(
            ({ videoEditorId: _id, videoEditorUser: _user, ...reel }: any) => reel,
          )
        : rows;

    const cached = await getCachedReels(shootId);
    if (cached) {
      return NextResponse.json({
        success: true,
        data: forCaller(cached as any[]),
        cached: true,
      });
    }

    // BACK-03: bound the query even though this list is already scoped to a
    // single shoot (defense in depth against a pathologically large shoot).
    const reels = await prisma.reel.findMany({
      where: { shootId },
      orderBy: [
        { displayOrder: "asc" }, // Order by displayOrder first if available
        { createdAt: "asc" }, // Fallback to creation order
      ],
      take: 1000,
      include: {
        videoAsset: {
          select: { id: true, name: true, fileSize: true, mimeType: true, createdAt: true },
        },
        videoEditorUser: { select: { id: true, name: true } },
      },
    });

    await cacheReels(reels, shootId);

    return NextResponse.json({
      success: true,
      data: forCaller(reels),
    });
  } catch (error) {
    logger.error("Error fetching reels:", error);
    return NextResponse.json(
      { error: "Failed to fetch reels" },
      { status: 500 },
    );
  }
}
