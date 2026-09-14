import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import {
  invalidateShootCache,
  getCachedShootById,
  setCachedShootById,
} from "@/lib/cache/shoots";

// GET single shoot
export async function GET(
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

    const { id: shootId } = await context.params;

    const cached = await getCachedShootById(shootId);
    if (cached != null) {
      return NextResponse.json({ success: true, data: cached });
    }

    const shoot = await prisma.shoot.findUnique({
      where: { id: shootId },
      include: {
        client: true,
        team: true,
        assets: true,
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

    if (!shoot) {
      return NextResponse.json(
        { success: false, error: "Shoot not found" },
        { status: 404 }
      );
    }

    await setCachedShootById(shootId, shoot);

    return NextResponse.json({
      success: true,
      data: shoot,
    });
  } catch (error) {
    logger.error("Get shoot error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PATCH update shoot (including status changes)
export async function PATCH(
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

    // Only Directors, Project Managers, and Team Managers can update shoots
    if (!hasPermission(userRole, "UPDATE_SHOOT")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 }
      );
    }

    const { id: shootId } = await context.params;
    const body = await request.json();

    // Get the existing shoot to check permissions
    const existingShoot = await prisma.shoot.findUnique({
      where: { id: shootId },
      include: { team: true },
    });

    if (!existingShoot) {
      return NextResponse.json(
        { success: false, error: "Shoot not found" },
        { status: 404 }
      );
    }

    // Team Managers can only edit their team's shoots
    if (userRole === "TEAM_MANAGER") {
      const teamMembership = await prisma.teamMembership.findFirst({
        where: {
          userId: session.user.id,
          teamId: existingShoot.teamId || "",
          role: "manager",
        },
      });

      if (!teamMembership) {
        return NextResponse.json(
          {
            success: false,
            error: "You can only edit shoots for your team",
          },
          { status: 403 }
        );
      }
    }

    // Update the shoot
    const updatedShoot = await prisma.shoot.update({
      where: { id: shootId },
      data: body,
      include: {
        client: true,
        team: true,
      },
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "updated",
      entityType: "shoot",
      entityId: shootId,
      description: `Updated shoot "${existingShoot.title}"`,
      metadata: {
        shootId,
        clientId: existingShoot.clientId,
        teamId: existingShoot.teamId,
      },
      oldValues: {
        title: existingShoot.title,
        date: existingShoot.date,
        status: existingShoot.status,
        shootType: existingShoot.shootType,
        duration: existingShoot.duration,
        timeSlot: existingShoot.timeSlot,
        location: existingShoot.location,
        teamId: existingShoot.teamId,
      },
      newValues: {
        title: updatedShoot.title,
        date: updatedShoot.date,
        status: updatedShoot.status,
        shootType: updatedShoot.shootType,
        duration: updatedShoot.duration,
        timeSlot: updatedShoot.timeSlot,
        location: updatedShoot.location,
        teamId: updatedShoot.teamId,
      },
      teamId: existingShoot.teamId || undefined,
    });

    // Fetch updated shoot with all relations for SSE
    const updatedShootWithRelations = await prisma.shoot.findUnique({
      where: { id: shootId },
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

    // Invalidate shoot cache
    await invalidateShootCache(new Date(existingShoot.date), shootId);
    if (updatedShoot.date && updatedShoot.date !== existingShoot.date) {
      await invalidateShootCache(new Date(updatedShoot.date), shootId);
    }

    // Publish to Redis for SSE
    try {
      await publish("shoots:updated", {
        shoot: updatedShootWithRelations,
        userId: session.user.id,
      });
      if (updatedShoot.teamId) {
        await publish(`shoots:team:${updatedShoot.teamId}`, {
          shoot: updatedShootWithRelations,
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish shoot updated event:", error);
    }

    return NextResponse.json({
      success: true,
      data: updatedShootWithRelations,
      message: "Shoot updated successfully",
    });
  } catch (error) {
    logger.error("Update shoot error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE shoot
export async function DELETE(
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

    // Only Directors and Project Managers can delete shoots
    if (!hasPermission(userRole, "DELETE_SHOOT")) {
      return NextResponse.json(
        { success: false, error: "Only directors and PMs can delete shoots" },
        { status: 403 }
      );
    }

    const { id: shootId } = await context.params;

    // Get shoot info before deletion for logging
    const shoot = await prisma.shoot.findUnique({
      where: { id: shootId },
      include: {
        client: true,
        team: true,
      },
    });

    await prisma.shoot.delete({
      where: { id: shootId },
    });

    // Log the activity
    if (shoot) {
      await createActivityLog({
        userId: session.user.id,
        action: "deleted",
        entityType: "shoot",
        entityId: shootId,
        description: `Deleted shoot "${shoot.title}" for ${shoot.client.name}`,
        metadata: {
          shootId,
          title: shoot.title,
          clientId: shoot.clientId,
          teamId: shoot.teamId,
        },
        teamId: shoot.teamId || undefined,
      });

      await invalidateShootCache(new Date(shoot.date), shootId);

      try {
        await publish("shoots:deleted", {
          shootId,
          shoot,
          userId: session.user.id,
        });
        if (shoot.teamId) {
          await publish(`shoots:team:${shoot.teamId}`, {
            type: "deleted",
            shootId,
            shoot,
            userId: session.user.id,
          });
        }
      } catch (error) {
        logger.error("Failed to publish shoot deleted event:", error);
      }
    }

    return NextResponse.json({
      success: true,
      message: "Shoot deleted successfully",
    });
  } catch (error) {
    logger.error("Delete shoot error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
