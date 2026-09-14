import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { publish } from "@/lib/pubsub";
import { invalidateShootCache } from "@/lib/cache/shoots";

type StageStatus = "not_started" | "in_progress" | "completed" | "blocked";

const STAGE_STATUS_VALUES: readonly StageStatus[] = [
  "not_started",
  "in_progress",
  "completed",
  "blocked",
] as const;

const normalizeStageKey = (value: string | undefined | null) => {
  if (!value) return "";
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");

  if (
    normalized.includes("client") &&
    normalized.includes("topic") &&
    normalized.includes("approval")
  ) {
    return "client_approval_topics";
  }

  if (
    normalized.includes("client") &&
    normalized.includes("script") &&
    normalized.includes("approval")
  ) {
    return "client_approval_script";
  }

  if (normalized.includes("topic")) {
    return "topics_planning";
  }

  if (normalized.includes("script")) {
    return "script_writing";
  }

  if (normalized.includes("shoot")) {
    return "shooting";
  }

  if (normalized.includes("edit")) {
    return "editing";
  }

  if (normalized.includes("deliver")) {
    return "delivery";
  }

  return normalized;
};

const resolveStageStatus = (value: unknown, fallback: StageStatus) =>
  typeof value === "string" && STAGE_STATUS_VALUES.includes(value as StageStatus)
    ? (value as StageStatus)
    : fallback;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;
    if (!hasPermission(userRole, "CREATE_SHOOT")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 }
      );
    }

    const { id: shootId } = await context.params;
    const body = await request.json();
    const stageKey = normalizeStageKey(body?.stage);

    if (!stageKey) {
      return NextResponse.json(
        {
          success: false,
          error: "Stage identifier is required to create a shoot stage",
        },
        { status: 400 }
      );
    }

    const initialStatus = resolveStageStatus(
      body?.initialStatus,
      "not_started"
    );

    const dueDate =
      typeof body?.dueDate === "string" && body.dueDate
        ? new Date(body.dueDate)
        : null;

    const existingStage = await prisma.shootStage.findFirst({
      where: {
        shootId,
        stage: stageKey,
      },
      include: {
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    const nextCompletedAt =
      initialStatus === "completed"
        ? existingStage?.completedAt ?? new Date()
        : null;

    const normalizedDueDate = dueDate ?? existingStage?.dueDate ?? new Date();

    const updateData: Parameters<typeof prisma.shootStage.update>[0]["data"] = {
      status: initialStatus,
      completedAt: nextCompletedAt,
      dueDate: normalizedDueDate,
    };

    const createData: Parameters<typeof prisma.shootStage.create>[0]["data"] = {
      shootId,
      stage: stageKey,
      status: initialStatus,
      completedAt: initialStatus === "completed" ? new Date() : null,
      dueDate: dueDate ?? new Date(),
    };

    const stage = existingStage
      ? await prisma.shootStage.update({
          where: { id: existingStage.id },
          data: updateData,
          include: {
            assignedTo: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        })
      : await prisma.shootStage.create({
          data: createData,
          include: {
            assignedTo: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        });

    await invalidateShootCache(undefined, shootId);
    try {
      await publish(`shoots:${shootId}`, { type: "stages_updated", shootId, stage });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data: {
        stage,
      },
    });
  } catch (error) {
    logger.error("Create shoot stage error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Failed to create or fetch shoot stage",
      },
      { status: 500 }
    );
  }
}


