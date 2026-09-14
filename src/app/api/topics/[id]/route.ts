import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateTopicsCache } from "@/lib/cache/topics";

const updateTopicSchema = z.object({
  name: z.string().min(1, "Topic name is required"),
});

// PUT - Update a topic
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "UPDATE_TOPIC");
    if (permError) return permError;

    const { id: topicId } = await context.params;
    const body = await request.json();
    const validatedData = updateTopicSchema.parse(body);

    // Get existing topic
    const existingTopic = await prisma.topic.findUnique({
      where: { id: topicId },
      include: {
        shoot: {
          select: { title: true, teamId: true },
        },
      },
    });

    if (!existingTopic) {
      return NextResponse.json(
        { error: "Topic not found" },
        { status: 404 }
      );
    }

    // Check if new name already exists for this shoot
    if (validatedData.name !== existingTopic.name) {
      const duplicateTopic = await prisma.topic.findUnique({
        where: {
          shootId_name: {
            shootId: existingTopic.shootId,
            name: validatedData.name,
          },
        },
      });

      if (duplicateTopic) {
        return NextResponse.json(
          { error: "Topic with this name already exists for this shoot" },
          { status: 400 }
        );
      }
    }

    // Update topic
    const updatedTopic = await prisma.topic.update({
      where: { id: topicId },
      data: {
        name: validatedData.name,
      },
    });

    // Update all reels that use this topic (if name changed)
    if (validatedData.name !== existingTopic.name) {
      await prisma.reel.updateMany({
        where: { topicId: topicId },
        data: {
          // Update the topics string field for backward compatibility
          topics: validatedData.name,
        },
      });
    }

    // Log the activity
    try {
      await createActivityLog({
        userId: session.user.id,
        action: "updated",
        entityType: "topic",
        entityId: topicId,
        description: `Topic updated from "${existingTopic.name}" to "${validatedData.name}" for shoot "${existingTopic.shoot.title}"`,
        metadata: {
          topic: validatedData.name,
          shootId: existingTopic.shootId,
          shootTitle: existingTopic.shoot.title,
        },
        oldValues: {
          topic: existingTopic.name,
        },
        newValues: {
          topic: validatedData.name,
        },
        teamId: existingTopic.shoot.teamId || undefined,
      });
    } catch (logError) {
      logger.error("Failed to log topic update:", logError);
    }

    await invalidateTopicsCache(existingTopic.shootId);
    try {
      await publish(`topics:shoot:${existingTopic.shootId}`, {
        type: "updated",
        topic: updatedTopic,
      });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data: updatedTopic,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }

    logger.error("Error updating topic:", error);
    return NextResponse.json(
      { error: "Failed to update topic" },
      { status: 500 }
    );
  }
}

// DELETE - Delete a topic
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "DELETE_TOPIC");
    if (permError) return permError;

    const { id: topicId } = await context.params;

    // Get topic info before deletion
    const topic = await prisma.topic.findUnique({
      where: { id: topicId },
      include: {
        shoot: {
          select: { title: true, teamId: true },
        },
        reels: {
          select: { id: true },
        },
      },
    });

    if (!topic) {
      return NextResponse.json(
        { error: "Topic not found" },
        { status: 404 }
      );
    }

    // Check if topic is used by any reels
    const reelCount = topic.reels.length;
    if (reelCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete topic. It is used by ${reelCount} reel(s). Please delete or update the reels first.`,
        },
        { status: 400 }
      );
    }

    // Delete topic
    await prisma.topic.delete({
      where: { id: topicId },
    });

    // Log the activity
    try {
      await createActivityLog({
        userId: session.user.id,
        action: "deleted",
        entityType: "topic",
        entityId: topicId,
        description: `Topic "${topic.name}" deleted from shoot "${topic.shoot.title}"`,
        metadata: {
          topic: topic.name,
          shootId: topic.shootId,
          shootTitle: topic.shoot.title,
        },
        oldValues: {
          topic: topic.name,
        },
        teamId: topic.shoot.teamId || undefined,
      });
    } catch (logError) {
      logger.error("Failed to log topic deletion:", logError);
    }

    await invalidateTopicsCache(topic.shootId);
    try {
      await publish(`topics:shoot:${topic.shootId}`, {
        type: "deleted",
        topicId,
      });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      message: "Topic deleted successfully",
    });
  } catch (error) {
    logger.error("Error deleting topic:", error);
    return NextResponse.json(
      { error: "Failed to delete topic" },
      { status: 500 }
    );
  }
}

