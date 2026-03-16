import { prisma } from "@/lib/db";
import { publish } from "@/lib/pubsub";
import { invalidateLogsCache } from "@/lib/cache/activity-logs";
import { logger } from "@/lib/logger";

interface CreateLogParams {
  userId: string;
  action: string;
  entityType: string;
  entityId?: string;
  description: string;
  metadata?: Record<string, any>;
  teamId?: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
}

/**
 * Helper function to create activity logs
 * This is called from API endpoints to track user actions
 * Automatically captures old vs new values for updates
 */
export async function createActivityLog(params: CreateLogParams) {
  try {
    // Build comprehensive metadata with old/new values
    const metadata: Record<string, any> = {
      ...(params.metadata || {}),
    };

    // Add old and new values if provided
    if (params.oldValues && Object.keys(params.oldValues).length > 0) {
      metadata.oldValues = params.oldValues;
    }
    if (params.newValues && Object.keys(params.newValues).length > 0) {
      metadata.newValues = params.newValues;
    }

    // If both old and new values exist, create a changes summary
    if (params.oldValues && params.newValues) {
      const changes: Record<string, { from: any; to: any }> = {};
      const allKeys = new Set([
        ...Object.keys(params.oldValues),
        ...Object.keys(params.newValues),
      ]);

      for (const key of allKeys) {
        const oldVal = params.oldValues[key];
        const newVal = params.newValues[key];
        if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
          changes[key] = { from: oldVal, to: newVal };
        }
      }

      if (Object.keys(changes).length > 0) {
        metadata.changes = changes;
      }
    }

    const log = await prisma.activityLog.create({
      data: {
        userId: params.userId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        description: params.description,
        metadata: metadata,
        teamId: params.teamId,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
          },
        },
        team: {
          select: {
            id: true,
            name: true,
            color: true,
          },
        },
      },
    });

    // Publish to Redis for SSE
    try {
      await publish("activity-logs:new", log);
      if (params.teamId) {
        await publish(`activity-logs:team:${params.teamId}`, log);
      }
    } catch (error) {
      // Don't fail if Redis is unavailable
      logger.error("Failed to publish activity log event:", error);
    }

    // Invalidate activity logs cache so GET /api/activity-logs returns fresh data
    try {
      await invalidateLogsCache();
    } catch (error) {
      logger.error("Failed to invalidate activity logs cache:", error);
    }

    return log;
  } catch (error) {
    // Don't throw errors for logging failures - just log to console
    logger.error("Failed to create activity log:", error);
    return null;
  }
}
