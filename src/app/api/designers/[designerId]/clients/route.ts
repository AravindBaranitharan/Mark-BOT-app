import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";
import {
  getCachedDesignerClients,
  cacheDesignerClients,
  invalidateDesignerClientsCache,
} from "@/lib/cache/manager-designer-clients";

type RouteContext = {
  params: Promise<{
    designerId: string;
  }>;
};

// POST: Assign a client to a designer (replaces if already assigned)
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { designerId } = await context.params;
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
    // Directors and Project Managers can assign clients to any designer
    const canAssignToAnyone = hasPermission(userRole, "ASSIGN_CLIENT_TO_DESIGNER");

    // If not a Director/PM, verify if current user is a designer
    // Designers can only assign clients to themselves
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

      const isCurrentUserDesigner = currentUser?.teamMemberships.some(
        (membership) => {
          const typeMatch =
            membership.team.description?.match(/\[TYPE:(.+?)\]/);
          const teamTypeId = typeMatch ? typeMatch[1] : null;
          return teamTypeId === "designing";
        },
      );

      if (!isCurrentUserDesigner) {
        return NextResponse.json(
          {
            success: false,
            error: "Insufficient permissions to assign clients",
          },
          { status: 403 },
        );
      }

      // Designers can only assign clients to themselves
      if (session.user.id !== designerId) {
        return NextResponse.json(
          { success: false, error: "You can only assign clients to yourself" },
          { status: 403 },
        );
      }
    }

    // Verify designer is a member of designing team
    const designer = await prisma.user.findUnique({
      where: { id: designerId },
      include: {
        teamMemberships: {
          include: {
            team: true,
          },
        },
      },
    });

    if (!designer) {
      return NextResponse.json(
        { success: false, error: "Designer not found" },
        { status: 404 },
      );
    }

    const isDesigner = designer.teamMemberships.some((membership) => {
      const typeMatch = membership.team.description?.match(/\[TYPE:(.+?)\]/);
      const teamTypeId = typeMatch ? typeMatch[1] : null;
      return teamTypeId === "designing";
    });

    if (!isDesigner) {
      return NextResponse.json(
        { success: false, error: "User is not a designer" },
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

    // Check if client is already assigned to another designer
    const existingAssignment = await prisma.designerAssignment.findUnique({
      where: { clientId },
      include: {
        designer: true,
      },
    });

    let assignment;
    if (existingAssignment) {
      // Update existing assignment (transfer)
      assignment = await prisma.designerAssignment.update({
        where: { clientId },
        data: {
          designerId,
          assignedBy: session.user.id,
        },
        include: {
          client: true,
          designer: true,
        },
      });

      await createActivityLog({
        userId: session.user.id,
        action: "client_reassigned",
        entityType: "designer_assignment",
        entityId: assignment.id,
        description: `Transferred client "${client.name}" from ${existingAssignment.designer.name || existingAssignment.designer.email} to ${designer.name || designer.email}`,
        metadata: {
          assignmentId: assignment.id,
          clientId,
          oldDesignerId: existingAssignment.designerId,
          newDesignerId: designerId,
        },
      });
    } else {
      // Create new assignment
      assignment = await prisma.designerAssignment.create({
        data: {
          clientId,
          designerId,
          assignedBy: session.user.id,
        },
        include: {
          client: true,
          designer: true,
        },
      });

      await createActivityLog({
        userId: session.user.id,
        action: "client_assigned",
        entityType: "designer_assignment",
        entityId: assignment.id,
        description: `Assigned client "${client.name}" to ${designer.name || designer.email}`,
        metadata: {
          assignmentId: assignment.id,
          clientId,
          designerId,
        },
      });
    }

    await invalidateDesignerClientsCache(designerId);
    if (existingAssignment) {
      await invalidateDesignerClientsCache(existingAssignment.designerId);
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

// GET: Get all clients assigned to a designer (or all clients for Directors/PMs)
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { designerId } = await context.params;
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
    // Otherwise, always filter by the specific designerId in the URL path
    const isDirectorOrPM = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);
    const cacheByDesigner = !(isDirectorOrPM && allClients);

    if (cacheByDesigner) {
      const cached = await getCachedDesignerClients(designerId);
      if (cached) {
        return NextResponse.json({
          success: true,
          data: cached,
          cached: true,
        });
      }
    }

    let assignments;
    if (isDirectorOrPM && allClients) {
      // Get all assignments for all designers (only when ?all=true is specified)
      assignments = await prisma.designerAssignment.findMany({
        include: {
          client: {
            include: {
              postingSchedule: true,
              team: true,
            },
          },
          designer: {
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
      // Always filter by the specific designerId when counting or viewing per-designer
      assignments = await prisma.designerAssignment.findMany({
        where: { designerId },
        include: {
          client: {
            include: {
              postingSchedule: true,
              team: true,
            },
          },
          designer: {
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
        designer: {
          id: assignment.designer.id,
          name: assignment.designer.name,
          email: assignment.designer.email,
        },
      },
      postingSchedule: assignment.client.postingSchedule,
      team: assignment.client.team,
    }));

    if (cacheByDesigner) {
      await cacheDesignerClients(designerId, responseData);
    }

    return NextResponse.json({
      success: true,
      data: responseData,
    });
  } catch (error) {
    logger.error("Get assigned clients error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
