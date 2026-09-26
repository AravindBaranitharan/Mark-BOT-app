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
import {
  parseDateTimeLocal,
  formatDateTimeLocal,
  startOfDayLocal,
} from "@/lib/utils";
import { sendShootPostponedEmail } from "@/lib/email/service";

const postponeShootSchema = z.object({
  newDate: z.string(),
  title: z.string().optional(),
  shootType: z.enum(["indoor", "outdoor"]).optional(),
  duration: z.enum(["full", "half"]).optional(),
  timeSlot: z.enum(["forenoon", "afternoon"]).nullable().optional(),
  videographerTeam: z.string().optional(),
  location: z.string().optional(),
  contactPerson: z.string().optional(),
  notes: z.string().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  let body: any = null;
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;
    const { id: oldShootId } = await context.params;
    body = await request.json();

    // Log request body for debugging
    console.log("🔍 Postpone request body:", body);

    const {
      newDate,
      title,
      shootType,
      duration,
      timeSlot,
      videographerTeam,
      location,
      contactPerson,
      notes,
    } = postponeShootSchema.parse(body);

    // Check if old shoot exists and get all related data
    const oldShoot = await prisma.shoot.findUnique({
      where: { id: oldShootId },
      include: {
        client: true,
        team: true,
        shootStages: {
          include: {
            assignedTo: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
        reels: true,
      },
    });

    if (!oldShoot) {
      return NextResponse.json(
        { success: false, error: "Shoot not found" },
        { status: 404 },
      );
    }

    // A cancelled or completed shoot cannot be postponed again. This also stops
    // two staff (or two tabs) from accepting the same request and creating a
    // duplicate shoot, since the first postpone marks the old shoot cancelled.
    if (oldShoot.status === "cancelled" || oldShoot.status === "completed") {
      return NextResponse.json(
        {
          success: false,
          error: `This shoot is already ${oldShoot.status} and cannot be postponed`,
        },
        { status: 409 },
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

    const canPostpone =
      hasPermission(userRole, "UPDATE_SHOOT") ||
      (userRole === "TEAM_MANAGER" &&
        oldShoot.teamId !== null &&
        managerTeamIds.includes(oldShoot.teamId));

    if (!canPostpone) {
      // Log debug information for troubleshooting
      if (userRole === "TEAM_MANAGER") {
        console.log("Permission check failed for TEAM_MANAGER (postpone):", {
          userId: session.user.id,
          shootId: oldShoot.id,
          shootTeamId: oldShoot.teamId,
          managerTeamIds,
          isTeamMember:
            oldShoot.teamId !== null &&
            managerTeamIds.includes(oldShoot.teamId),
        });
      }
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    // Create new shoot with updated data - parse date in local timezone (IST)
    const shootDate = parseDateTimeLocal(newDate);
    shootDate.setHours(12, 0, 0, 0);

    const newShoot = await prisma.shoot.create({
      data: {
        date: shootDate,
        title: title || oldShoot.title,
        clientId: oldShoot.clientId,
        teamId: oldShoot.teamId,
        shootType: shootType || oldShoot.shootType,
        duration: duration || oldShoot.duration,
        timeSlot: duration === "half" ? timeSlot || oldShoot.timeSlot : null,
        videographerTeam: videographerTeam ?? oldShoot.videographerTeam,
        location: location ?? oldShoot.location,
        contactPerson: contactPerson ?? oldShoot.contactPerson,
        notes: notes ?? oldShoot.notes,
        status: "scheduled",
      },
      include: {
        client: true,
        team: true,
      },
    });

    // Copy all shoot stages to the new shoot
    for (const stage of oldShoot.shootStages) {
      await prisma.shootStage.create({
        data: {
          shootId: newShoot.id,
          stage: stage.stage,
          status: stage.status,
          dueDate: stage.dueDate,
          completedAt: stage.completedAt,
          notes: stage.notes,
          blockers: stage.blockers,
          assignedToId: stage.assignedToId,
        },
      });
    }

    // Copy all reels to the new shoot
    for (const reel of oldShoot.reels) {
      await prisma.reel.create({
        data: {
          shootId: newShoot.id,
          clientId: reel.clientId,
          topics: reel.topics,
          writersName: reel.writersName,
          videoEditor: reel.videoEditor,
          videoStatus: reel.videoStatus,
          completedDate: reel.completedDate,
          qc: reel.qc,
          deliveredDate: reel.deliveredDate,
          postedBy: reel.postedBy,
          postedDate: reel.postedDate,
          link: reel.link,
          shootDate: reel.shootDate,
        },
      });
    }

    // Mark the old shoot as cancelled instead of deleting it
    // This way it remains visible on the calendar with cancelled status
    await prisma.shoot.update({
      where: { id: oldShootId },
      data: { status: "cancelled" },
    });

    // Postponing answers any open client reschedule request for this shoot, so the
    // request is closed in the same step instead of relying on a second call
    await prisma.shootRescheduleRequest.updateMany({
      where: { shootId: oldShootId, status: "pending" },
      data: {
        status: "accepted",
        resolvedAt: new Date(),
        resolvedById: session.user.id,
      },
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "shoot_postponed",
      entityType: "shoot",
      entityId: newShoot.id,
      description: `Postponed shoot "${oldShoot.title}" from ${new Date(
        oldShoot.date,
      ).toLocaleDateString()} to ${new Date(newDate).toLocaleDateString()}`,
      metadata: {
        oldShootId: oldShootId,
        newShootId: newShoot.id,
        clientId: oldShoot.clientId,
        teamId: oldShoot.teamId,
        oldDate: formatDateTimeLocal(oldShoot.date), // Use local timezone (IST)
        newDate: newDate,
      },
      teamId: oldShoot.teamId || undefined,
    });

    // Fetch the new shoot with all relations for SSE
    const newShootWithRelations = await prisma.shoot.findUnique({
      where: { id: newShoot.id },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            email: true,
            company: true,
            requiresTopicsApproval: true,
          },
        },
        team: {
          select: {
            id: true,
            name: true,
            color: true,
          },
        },
        shootStages: {
          include: {
            assignedTo: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
          orderBy: {
            dueDate: "asc",
          },
        },
      },
    });

    // Invalidate shoot cache for both old and new dates
    await invalidateShootCache(new Date(oldShoot.date));
    await invalidateShootCache(new Date(newDate));

    // Publish to Redis for SSE
    try {
      await publish("shoots:created", {
        shoot: newShootWithRelations,
        userId: session.user.id,
      });
      await publish("shoots:status-changed", {
        shoot: { ...oldShoot, status: "cancelled" },
        oldStatus: oldShoot.status,
        newStatus: "cancelled",
        userId: session.user.id,
      });
      if (oldShoot.teamId) {
        await publish(`shoots:team:${oldShoot.teamId}`, {
          type: "postponed",
          oldShoot: { ...oldShoot, status: "cancelled" },
          newShoot: newShootWithRelations,
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish shoot postponed event:", error);
    }

    // Email + in-app notifications for team members about the postponement
    try {
      if (oldShoot.teamId) {
        const teamMembers = await prisma.teamMembership.findMany({
          where: { teamId: oldShoot.teamId },
          include: { user: { select: { id: true, email: true } } },
        });

        const oldDateStr = new Date(oldShoot.date).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
        const newDateStr = new Date(newDate).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

        const emails = teamMembers.map((m) => m.user.email).filter(Boolean) as string[];
        if (emails.length > 0) {
          await sendShootPostponedEmail({
            to: emails,
            shootTitle: oldShoot.title,
            oldDate: oldDateStr,
            newDate: newDateStr,
            location: oldShoot.location || undefined,
            clientName: oldShoot.client.name,
            teamName: oldShoot.team?.name || undefined,
            contactPerson: oldShoot.contactPerson || undefined,
          });
        }

        await Promise.all(
          teamMembers.map(async ({ user }) => {
            const notification = await prisma.notification.create({
              data: {
                userId: user.id,
                type: "CALENDAR_CHANGE",
                title: "Shoot Postponed",
                message: `"${oldShoot.title}" has been rescheduled from ${oldDateStr} to ${newDateStr}.`,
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
      logger.error("Failed to send shoot postponed notifications:", emailErr);
    }

    // In-app notification for the client (also covers staff accepting a client
    // reschedule request). Never blocks the request.
    try {
      const fmt = (d: Date) =>
        d.toLocaleDateString("en-IN", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        });
      await notifyClient(oldShoot.clientId, {
        type: "CALENDAR_CHANGE",
        title: "Shoot rescheduled",
        message: `Your shoot "${newShoot.title}" has been moved to ${fmt(
          new Date(newShoot.date),
        )} (previously ${fmt(new Date(oldShoot.date))}).`,
        link: "/client-portal/calendar",
      });
    } catch (notifyErr) {
      logger.error("Failed to notify client about postponed shoot:", notifyErr);
    }

    return NextResponse.json({
      success: true,
      data: newShootWithRelations,
      message: "Shoot postponed successfully",
    });
  } catch (error) {
    logger.error("Postpone shoot error:", error);
    if (error instanceof z.ZodError) {
      logger.error("Validation errors:", error.issues);
      logger.error("Request body:", body);
      return NextResponse.json(
        {
          success: false,
          error: "Invalid request data",
          details: error.issues.map((e) => ({
            path: e.path.join("."),
            message: e.message,
          })),
        },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
