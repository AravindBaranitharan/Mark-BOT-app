import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import {
  getCachedTopics,
  setCachedTopics,
  invalidateTopicsCache,
} from "@/lib/cache/topics";

const createTopicSchema = z.object({
  name: z.string().min(1, "Topic name is required"),
  shootId: z.string().min(1, "Shoot ID is required"),
});

const updateTopicSchema = z.object({
  name: z.string().min(1, "Topic name is required"),
});

// GET - Fetch topics for a shoot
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
        { status: 400 }
      );
    }

    const cached = await getCachedTopics(shootId);
    if (cached != null) {
      return NextResponse.json({ success: true, data: cached });
    }

    // BACK-03: bound the query even though this list is already scoped to a
    // single shoot (defense in depth against a pathologically large shoot).
    const topics = await prisma.topic.findMany({
      where: { shootId },
      orderBy: { name: "asc" },
      take: 1000,
    });

    await setCachedTopics(shootId, topics);

    return NextResponse.json({
      success: true,
      data: topics,
    });
  } catch (error) {
    logger.error("Error fetching topics:", error);
    return NextResponse.json(
      { error: "Failed to fetch topics" },
      { status: 500 }
    );
  }
}

// POST - Create a new topic
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "CREATE_TOPIC");
    if (permError) return permError;

    const body = await request.json();
    const validatedData = createTopicSchema.parse(body);

    // Check if topic already exists for this shoot
    const existingTopic = await prisma.topic.findUnique({
      where: {
        shootId_name: {
          shootId: validatedData.shootId,
          name: validatedData.name,
        },
      },
    });

    if (existingTopic) {
      return NextResponse.json(
        { error: "Topic already exists for this shoot" },
        { status: 400 }
      );
    }

    // Get shoot info for logging
    const shoot = await prisma.shoot.findUnique({
      where: { id: validatedData.shootId },
      select: { title: true, teamId: true },
    });

    if (!shoot) {
      return NextResponse.json(
        { error: "Shoot not found" },
        { status: 404 }
      );
    }

    // Create topic
    const topic = await prisma.topic.create({
      data: {
        name: validatedData.name,
        shootId: validatedData.shootId,
      },
    });

    // Log the activity
    try {
      await createActivityLog({
        userId: session.user.id,
        action: "created",
        entityType: "topic",
        entityId: topic.id,
        description: `Topic "${validatedData.name}" added for shoot "${shoot.title}"`,
        metadata: {
          topic: validatedData.name,
          shootId: validatedData.shootId,
          shootTitle: shoot.title,
        },
        newValues: {
          topic: validatedData.name,
        },
        teamId: shoot.teamId || undefined,
      });
    } catch (logError) {
      logger.error("Failed to log topic creation:", logError);
      // Don't block the request if logging fails
    }

    await invalidateTopicsCache(validatedData.shootId);
    try {
      await publish(`topics:shoot:${validatedData.shootId}`, {
        type: "created",
        topic,
      });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data: topic,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }

    logger.error("Error creating topic:", error);
    return NextResponse.json(
      { error: "Failed to create topic" },
      { status: 500 }
    );
  }
}

