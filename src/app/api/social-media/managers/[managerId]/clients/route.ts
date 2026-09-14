import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";
import {
  getCachedManagerClients,
  cacheManagerClients,
  invalidateManagerClientsCache,
} from "@/lib/cache/manager-designer-clients";

type RouteContext = {
  params: Promise<{
    managerId: string;
  }>;
};

/** Deduplicate by client id so we never return duplicate clients (keep first occurrence). */
function dedupeByClientId<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

// POST: Assign a client to a manager (replaces if already assigned)
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { managerId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = await request.json();
    const { clientId } = body;

    if (!clientId) {
      return NextResponse.json(
        { success: false, error: "Client ID is required" },
        { status: 400 },
      );
    }

    const userRole = session.user.role;

    // Check if current user has permission to assign clients
    // Directors and Project Managers can assign clients to any social media manager
    const canAssignToAnyone = hasPermission(userRole, "ASSIGN_CLIENT_TO_SM_MANAGER");

    // If not a Director/PM, verify if current user is a social media manager
    // Social media managers can only assign clients to themselves
    if (!canAssignToAnyone) {
      const currentUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        include: {
          teamMemberships: {
            include: {
              team: true,
            },
          },
        },
      });

      const isCurrentUserSocialMediaManager = currentUser?.teamMemberships.some(
        (membership) => {
          const typeMatch =
            membership.team.description?.match(/\[TYPE:(.+?)\]/);
          const teamTypeId = typeMatch ? typeMatch[1] : null;
          return teamTypeId === "social-media-marketing";
        },
      );

      if (!isCurrentUserSocialMediaManager) {
        return NextResponse.json(
          {
            success: false,
            error: "Insufficient permissions to assign clients",
          },
          { status: 403 },
        );
      }

      // Social media managers can only assign clients to themselves
      if (session.user.id !== managerId) {
        return NextResponse.json(
          { success: false, error: "You can only assign clients to yourself" },
          { status: 403 },
        );
      }
    }

    // Verify manager is a member of social-media-marketing team
    const manager = await prisma.user.findUnique({
      where: { id: managerId },
      include: {
        teamMemberships: {
          include: {
            team: true,
          },
        },
      },
    });

    if (!manager) {
      return NextResponse.json(
        { success: false, error: "Manager not found" },
        { status: 404 },
      );
    }

    const isSocialMediaManager = manager.teamMemberships.some((membership) => {
      const typeMatch = membership.team.description?.match(/\[TYPE:(.+?)\]/);
      const teamTypeId = typeMatch ? typeMatch[1] : null;
      return teamTypeId === "social-media-marketing";
    });

    if (!isSocialMediaManager) {
      return NextResponse.json(
        { success: false, error: "User is not a social media manager" },
        { status: 403 },
      );
    }

    // Check if client exists
    const client = await prisma.client.findUnique({
      where: { id: clientId },
    });

    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    // Check if client is already assigned to another manager
    const existingAssignment =
      await prisma.socialMediaManagerAssignment.findUnique({
        where: { clientId },
        include: {
          manager: true,
        },
      });

    let assignment;
    if (existingAssignment) {
      // Update existing assignment (transfer)
      assignment = await prisma.socialMediaManagerAssignment.update({
        where: { clientId },
        data: {
          managerId,
          assignedBy: session.user.id,
        },
        include: {
          client: true,
          manager: true,
        },
      });

      await createActivityLog({
        userId: session.user.id,
        action: "client_reassigned",
        entityType: "social_media_assignment",
        entityId: assignment.id,
        description: `Transferred client "${client.name}" from ${existingAssignment.manager.name || existingAssignment.manager.email} to ${manager.name || manager.email}`,
        metadata: {
          assignmentId: assignment.id,
          clientId,
          oldManagerId: existingAssignment.managerId,
          newManagerId: managerId,
        },
      });
    } else {
      // Create new assignment
      assignment = await prisma.socialMediaManagerAssignment.create({
        data: {
          clientId,
          managerId,
          assignedBy: session.user.id,
        },
        include: {
          client: true,
          manager: true,
        },
      });

      await createActivityLog({
        userId: session.user.id,
        action: "client_assigned",
        entityType: "social_media_assignment",
        entityId: assignment.id,
        description: `Assigned client "${client.name}" to ${manager.name || manager.email}`,
        metadata: {
          assignmentId: assignment.id,
          clientId,
          managerId,
        },
      });
    }

    await invalidateManagerClientsCache(managerId);
    if (existingAssignment) {
      await invalidateManagerClientsCache(existingAssignment.managerId);
    }

    return NextResponse.json({
      success: true,
      data: assignment,
      message: existingAssignment
        ? "Client reassigned successfully"
        : "Client assigned successfully",
    });
  } catch (error) {
    logger.error("Assign client error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

// GET: Get all clients assigned to a manager (or all clients for Directors/PMs)
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { managerId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;
    const { searchParams } = new URL(request.url);
    const allClients = searchParams.get("all") === "true";

    // For Directors and Project Managers, they can request all clients with ?all=true
    // Otherwise, always filter by the specific managerId in the URL path
    const isDirectorOrPM = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);
    const cacheByManager = !(isDirectorOrPM && allClients);

    if (cacheByManager) {
      const cached = await getCachedManagerClients(managerId);
      if (cached) {
        const dedupedCached = dedupeByClientId(cached);
        return NextResponse.json({
          success: true,
          data: dedupedCached,
          cached: true,
        });
      }
    }

    let assignments;
    if (isDirectorOrPM && allClients) {
      // Get all assignments for all managers (only when ?all=true is specified)
      assignments = await prisma.socialMediaManagerAssignment.findMany({
        include: {
          client: {
            include: {
              postingSchedule: true,
              team: true,
            },
          },
          manager: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          assignedAt: "desc",
        },
      });
    } else {
      // Always filter by the specific managerId when counting or viewing per-manager
      assignments = await prisma.socialMediaManagerAssignment.findMany({
        where: { managerId },
        include: {
          client: {
            include: {
              postingSchedule: true,
              team: true,
            },
          },
          manager: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          assignedAt: "desc",
        },
      });
    }

    const responseData = assignments.map((assignment) => ({
      id: assignment.client.id,
      name: assignment.client.name,
      email: assignment.client.email,
      company: assignment.client.company,
      assignment: {
        id: assignment.id,
        assignedAt: assignment.assignedAt,
        assignedBy: assignment.assignedBy,
        manager: {
          id: assignment.manager.id,
          name: assignment.manager.name,
          email: assignment.manager.email,
        },
      },
      postingSchedule: assignment.client.postingSchedule,
      team: assignment.client.team,
    }));

    const deduped = dedupeByClientId(responseData);

    if (cacheByManager) {
      await cacheManagerClients(managerId, deduped);
    }

    return NextResponse.json({
      success: true,
      data: deduped,
    });
  } catch (error) {
    logger.error("Get assigned clients error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
