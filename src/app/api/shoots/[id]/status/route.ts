import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { hasPermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { notifyClient } from "@/lib/notifications/notify";
import { invalidateShootCache } from "@/lib/cache/shoots";
import { invalidateNotificationsCache } from "@/lib/cache/notifications";
import { sendShootCancelledEmail } from "@/lib/email/service";
import { ensureEditTaskForReel } from "@/lib/board/auto-tasks";
import { isReelEditingFinished } from "@/lib/board/auto-task-rules";

const updateShootStatusSchema = z.object({
  status: z.enum(["scheduled", "completed", "cancelled", "postponed"]),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;
    const { id: shootId } = await context.params;
    const body = await request.json();
    const { status } = updateShootStatusSchema.parse(body);

    // Check if shoot exists
    const shoot = await prisma.shoot.findUnique({
      where: { id: shootId },
      include: {
        client: true,
        team: true,
      },
    });

    if (!shoot) {
      return NextResponse.json(
        { success: false, error: "Shoot not found" },
        { status: 404 },
      );
    }

    // Check permissions
    let managerTeamIds: string[] = [];
    if (userRole === "TEAM_MANAGER") {
      const memberships = await prisma.teamMembership.findMany({
        where: { userId: session.user.id },
        select: { teamId: true },
      });
      managerTeamIds = memberships.map((membership) => membership.teamId);
    }

    const canUpdateStatus =
      hasPermission(userRole, "UPDATE_SHOOT") ||
      (userRole === "TEAM_MANAGER" &&
        shoot.teamId !== null &&
        managerTeamIds.includes(shoot.teamId));

    if (!canUpdateStatus) {
      // Log debug information for troubleshooting
      if (userRole === "TEAM_MANAGER") {
        console.log("Permission check failed for TEAM_MANAGER:", {
          userId: session.user.id,
          shootId: shoot.id,
          shootTeamId: shoot.teamId,
          managerTeamIds,
          isTeamMember:
            shoot.teamId !== null && managerTeamIds.includes(shoot.teamId),
        });
      }
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    // Note: Removed 10-day constraint for marking shoots as completed
    // This allows marking shoots as completed at any time, which is useful for data onboarding

    // Update shoot status
    const updatedShoot = await prisma.shoot.update({
      where: { id: shootId },
      data: { status },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            email: true,
            company: true,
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

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "status_changed",
      entityType: "shoot",
      entityId: shoot.id,
      description: `Changed shoot "${shoot.title}" status from "${shoot.status}" to "${status}"`,
      metadata: {
        shootId: shoot.id,
        clientId: shoot.clientId,
        teamId: shoot.teamId,
      },
      oldValues: {
        status: shoot.status,
      },
      newValues: {
        status: updatedShoot.status,
      },
      teamId: shoot.teamId || undefined,
    });

    // Invalidate shoot cache
    await invalidateShootCache(new Date(shoot.date));

    // Publish to Redis for SSE
    try {
      await publish("shoots:status-changed", {
        shoot: updatedShoot,
        oldStatus: shoot.status,
        newStatus: status,
        userId: session.user.id,
      });
      if (shoot.teamId) {
        await publish(`shoots:team:${shoot.teamId}`, {
          type: "status-changed",
          shoot: updatedShoot,
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish shoot status changed event:", error);
    }

    // Email + in-app notifications for team members when a shoot is cancelled
    if (status === "cancelled") {
      try {
        if (shoot.teamId) {
          const teamMembers = await prisma.teamMembership.findMany({
            where: { teamId: shoot.teamId },
            include: { user: { select: { id: true, email: true } } },
          });

          const dateStr = new Date(shoot.date).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

          const emails = teamMembers.map((m) => m.user.email).filter(Boolean) as string[];
          if (emails.length > 0) {
            await sendShootCancelledEmail({
              to: emails,
              shootTitle: shoot.title,
              date: dateStr,
              location: shoot.location || undefined,
              clientName: shoot.client.name,
              teamName: shoot.team?.name || undefined,
              contactPerson: shoot.contactPerson || undefined,
            });
          }

          await Promise.all(
            teamMembers.map(async ({ user }) => {
              const notification = await prisma.notification.create({
                data: {
                  userId: user.id,
                  type: "CALENDAR_CHANGE",
                  title: "Shoot Cancelled",
                  message: `"${shoot.title}" scheduled for ${dateStr} has been cancelled.`,
                },
              });
              await invalidateNotificationsCache(user.id);
              await publish(`notifications:user:${user.id}`, {
                notification: { ...notification, createdAt: notification.createdAt.toISOString() },
              });
            }),
          );
        }
      } catch (emailErr) {
        logger.error("Failed to send shoot cancelled notifications:", emailErr);
      }
    }

    // Footage is in: put an "Edit" card on the client's Tasks board for every
    // reel of this shoot that still needs editing (a no-op for reels that
    // already have one). Never blocks the status change.
    if (status === "completed") {
      try {
        const reels = await prisma.reel.findMany({
          where: { shootId: shoot.id },
          select: { id: true, videoStatus: true },
          orderBy: { createdAt: "asc" },
        });
        for (const reel of reels) {
          if (isReelEditingFinished(reel)) continue;
          await ensureEditTaskForReel(reel.id);
        }
      } catch (taskErr) {
        logger.error("Failed to create edit tasks for completed shoot:", taskErr);
      }
    }

    // In-app notification for the client when the status actually changed
    if (
      status !== shoot.status &&
      (status === "completed" ||
        status === "cancelled" ||
        status === "postponed")
    ) {
      try {
        const clientDateStr = new Date(shoot.date).toLocaleDateString("en-IN", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        });
        const clientCopy = {
          completed: {
            title: "Shoot completed",
            message: `Your shoot "${shoot.title}" on ${clientDateStr} has been completed.`,
          },
          cancelled: {
            title: "Shoot cancelled",
            message: `Your shoot "${shoot.title}" scheduled for ${clientDateStr} has been cancelled.`,
          },
          postponed: {
            title: "Shoot postponed",
            message: `Your shoot "${shoot.title}" scheduled for ${clientDateStr} has been postponed. We will confirm the new date soon.`,
          },
        }[status];
        await notifyClient(shoot.clientId, {
          type: "CALENDAR_CHANGE",
          title: clientCopy.title,
          message: clientCopy.message,
          link: "/client-portal/calendar",
        });
      } catch (notifyErr) {
        logger.error("Failed to notify client about shoot status:", notifyErr);
      }
    }

    return NextResponse.json({
      success: true,
      data: updatedShoot,
      message: `Shoot ${status} successfully`,
    });
  } catch (error) {
    logger.error("Update shoot status error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: "Invalid status value" },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
