import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";
import { updateClientSchema } from "@/lib/validations";
import { z } from "zod";
import { publish } from "@/lib/pubsub";
import {
  invalidateClientCache,
  getCachedClient,
  cacheClient,
} from "@/lib/cache/clients";
import { invalidateDashboardStats } from "@/lib/cache/dashboard-stats";
import { invalidatePostingCounterCache } from "@/lib/cache/posting";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// GET a single client by ID
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const cached = await getCachedClient(clientId);
    if (cached) {
      return NextResponse.json({
        success: true,
        data: cached,
        cached: true,
      });
    }

    // Single round-trip: run client fetch and stashed count in parallel
    const [client, stashedCount] = await Promise.all([
      prisma.client.findUnique({
        where: { id: clientId },
        include: {
          team: true,
          shoots: {
            include: {
              team: true,
              client: true,
              reels: true,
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
          },
          invoices: true,
          reels: {
            include: {
              shoot: {
                select: {
                  id: true,
                  title: true,
                  date: true,
                },
              },
            },
            orderBy: [
              { postedDate: "desc" },
              { deliveredDate: "desc" },
              { createdAt: "desc" },
            ],
          },
        },
      }),
      prisma.reel.count({
        where: {
          clientId,
          videoStatus: {
            equals: "stashed",
            mode: "insensitive",
          },
        },
      }),
    ]);

    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    // Calculate postponed and cancelled counts
    const postponedCount =
      client.shoots?.filter((shoot) => shoot.status === "postponed").length ||
      0;
    const cancelledCount =
      client.shoots?.filter((shoot) => shoot.status === "cancelled").length ||
      0;

    const responseData = {
      ...client,
      inventoryVideos: stashedCount,
      postponedShootsCount: postponedCount,
      cancelledShootsCount: cancelledCount,
    };
    await cacheClient(clientId, responseData);

    return NextResponse.json({
      success: true,
      data: responseData,
    });
  } catch (error) {
    logger.error("Get client error:", error);
    return apiError(500, "Internal server error");
  }
}

// DELETE a client permanently
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;

    // Only Directors can permanently delete clients
    if (!hasPermission(userRole, "DELETE_CLIENT")) {
      return NextResponse.json(
        { success: false, error: "Only directors can delete clients" },
        { status: 403 },
      );
    }

    // Get client info before deletion for logging
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      include: {
        team: true,
      },
    });

    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    // Delete the client (cascade will handle related records based on schema)
    await prisma.client.delete({
      where: { id: clientId },
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "deleted",
      entityType: "client",
      entityId: clientId,
      description: `Deleted client "${client.name}"${
        client.company ? ` (${client.company})` : ""
      }`,
      metadata: {
        clientId,
        name: client.name,
        company: client.company,
        teamId: client.teamId,
      },
      oldValues: {
        name: client.name,
        email: client.email,
        company: client.company,
        phone: client.phone,
        niche: client.niche,
        teamId: client.teamId,
      },
      teamId: client.teamId || undefined,
    });

    // Invalidate caches
    await invalidateClientCache(client.teamId || undefined, clientId);
    await invalidateDashboardStats(); // Invalidate global overview

    // Publish to Redis for SSE
    try {
      await publish("clients:deleted", {
        clientId,
        client,
        userId: session.user.id,
      });
      if (client.teamId) {
        await publish(`clients:team:${client.teamId}`, {
          type: "deleted",
          clientId,
          client,
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish client deleted event:", error);
    }

    return NextResponse.json({
      success: true,
      message: "Client deleted successfully",
    });
  } catch (error) {
    logger.error("Delete client error:", error);
    return apiError(500, "Internal server error");
  }
}

// UPDATE a client
export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;

    // Only Directors and Project Managers can update clients
    if (!hasPermission(userRole, "UPDATE_CLIENT")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const body = await request.json();
    let validatedData;

    try {
      validatedData = updateClientSchema.parse(body);
    } catch (error) {
      logger.error("Validation error:", error);
      if (error instanceof z.ZodError) {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid input data",
            details: error.issues.map((e) => ({
              path: e.path.join("."),
              message: e.message,
            })),
          },
          { status: 400 },
        );
      }
      return NextResponse.json(
        { success: false, error: "Invalid input data" },
        { status: 400 },
      );
    }

    // Get existing client to capture old values
    const existingClient = await prisma.client.findUnique({
      where: { id: clientId },
      include: {
        team: true,
      },
    });

    if (!existingClient) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    // Prepare update payload
    const updatePayload: any = {};

    if (validatedData.name !== undefined)
      updatePayload.name = validatedData.name;
    if (validatedData.email !== undefined)
      updatePayload.email = validatedData.email;
    if (validatedData.company !== undefined)
      updatePayload.company = validatedData.company ?? null;
    if (validatedData.phone !== undefined)
      updatePayload.phone = validatedData.phone ?? null;
    if (validatedData.address !== undefined)
      updatePayload.address = validatedData.address ?? null;
    if (validatedData.niche !== undefined)
      updatePayload.niche = validatedData.niche;
    if (validatedData.teamId !== undefined)
      updatePayload.teamId = validatedData.teamId ?? null;
    if (validatedData.pointsOfContact !== undefined) {
      updatePayload.pointsOfContact = validatedData.pointsOfContact.map(
        (poc) => ({
          name: poc.name,
          email: poc.email ?? null,
          phone: poc.phone ?? null,
          designation: poc.designation ?? null,
        }),
      );
    }
    if (validatedData.projectType !== undefined)
      updatePayload.invoiceFormat = validatedData.projectType;
    if (validatedData.onboardingDate !== undefined) {
      updatePayload.startDate = validatedData.onboardingDate
        ? new Date(validatedData.onboardingDate)
        : null;
    }
    if (validatedData.billingCycle !== undefined)
      updatePayload.billingCycle = validatedData.billingCycle ?? null;
    if (validatedData.monthlyVideoTarget !== undefined)
      updatePayload.monthlyVideoTarget = validatedData.monthlyVideoTarget;

    // Update the client
    const updatedClient = await prisma.client.update({
      where: { id: clientId },
      data: updatePayload,
      include: {
        team: true,
      },
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "updated",
      entityType: "client",
      entityId: clientId,
      description: `Updated client "${existingClient.name}"`,
      metadata: {
        clientId,
        name: existingClient.name,
      },
      oldValues: {
        name: existingClient.name,
        email: existingClient.email,
        company: existingClient.company,
        phone: existingClient.phone,
        address: existingClient.address,
        niche: existingClient.niche,
        teamId: existingClient.teamId,
        isClosed: existingClient.isClosed,
        monthlyVideoTarget: existingClient.monthlyVideoTarget,
      },
      newValues: {
        name: updatedClient.name,
        email: updatedClient.email,
        company: updatedClient.company,
        phone: updatedClient.phone,
        address: updatedClient.address,
        niche: updatedClient.niche,
        teamId: updatedClient.teamId,
        isClosed: updatedClient.isClosed,
        monthlyVideoTarget: updatedClient.monthlyVideoTarget,
      },
      teamId: updatedClient.teamId || undefined,
    });

    // Invalidate caches
    await invalidateClientCache(existingClient.teamId || undefined, clientId);
    if (updatedClient.teamId !== existingClient.teamId) {
      await invalidateClientCache(updatedClient.teamId || undefined, clientId);
    }
    await invalidateDashboardStats(); // Invalidate global overview
    if (existingClient.monthlyVideoTarget !== updatedClient.monthlyVideoTarget) {
      // The posting counter caches the monthly cap
      await invalidatePostingCounterCache(clientId);
    }

    // Publish to Redis for SSE
    try {
      await publish("clients:updated", {
        client: updatedClient,
        userId: session.user.id,
      });
      if (updatedClient.teamId) {
        await publish(`clients:team:${updatedClient.teamId}`, {
          client: updatedClient,
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish client updated event:", error);
    }

    return NextResponse.json({
      success: true,
      data: updatedClient,
      message: "Client updated successfully",
    });
  } catch (error) {
    logger.error("Update client error:", error);
    return apiError(500, "Internal server error");
  }
}
