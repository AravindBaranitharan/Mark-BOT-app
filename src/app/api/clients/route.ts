import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { apiError } from "@/lib/api-error";
import { clientService } from "@/lib/db/services";
import { createClientSchema } from "@/lib/validations";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";
import { publish } from "@/lib/pubsub";
import {
  getCachedClients,
  cacheClients,
  invalidateClientCache,
} from "@/lib/cache/clients";
import { invalidateDashboardStats } from "@/lib/cache/dashboard-stats";
import { prisma } from "@/lib/db";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;

    // Check permissions - allow Directors, PMs, Team Managers, Accountants, and team members
    const hasDirectPermission = [
      "DIRECTOR",
      "PROJECT_MANAGER",
      "TEAM_MANAGER",
      "ACCOUNTANT",
    ].includes(userRole);

    // If user doesn't have direct permission, check if they're a member of any team
    // (This allows team members like designers to view clients)
    if (!hasDirectPermission) {
      const userTeams = await prisma.teamMembership.findMany({
        where: { userId: session.user.id },
        include: { team: true },
      });

      // If user is not a member of any team, deny access
      if (userTeams.length === 0) {
        return NextResponse.json(
          { success: false, error: "Insufficient permissions" },
          { status: 403 },
        );
      }
    }

    // Get teamId/pagination/search/status from query params
    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId") || undefined;
    const search = searchParams.get("search") || undefined;
    const statusParam = searchParams.get("status"); // "active" | "inactive" | null (all)
    const isActiveFilter =
      statusParam === "active" ? true : statusParam === "inactive" ? false : undefined;
    const limit = Math.min(
      parseInt(searchParams.get("limit") || "50", 10) || 50,
      200,
    );
    const offset = Math.max(
      parseInt(searchParams.get("offset") || "0", 10) || 0,
      0,
    );

    // Include inactive clients for Directors and Project Managers to show accurate stats
    const includeInactive = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);

    // Only cache the plain first page (no search/status filter) — paginated
    // or filtered results aren't worth caching given how many distinct keys
    // they'd produce.
    const cacheable = offset === 0 && !search && isActiveFilter === undefined;

    if (cacheable) {
      const cachedClients = await getCachedClients(teamId, includeInactive, limit);
      if (cachedClients) {
        return NextResponse.json({
          success: true,
          data: cachedClients.data,
          pagination: cachedClients.pagination,
          cached: true,
        });
      }
    }

    // Fetch from database (lightweight list: no projects/pipelines)
    const [clients, total, activeCount, scheduledShootsTotal] = await Promise.all([
      clientService.findAllForList(teamId, includeInactive, {
        search,
        take: limit,
        skip: offset,
        isActiveFilter,
      }),
      clientService.countForList(teamId, includeInactive, search, isActiveFilter),
      // Active count ignores the status filter so the UI can always show a
      // true "N active" figure regardless of which status tab is selected.
      clientService.countForList(teamId, includeInactive, search, true),
      // Aggregate across all matching clients, not just this page, so the
      // "Total Shoots" stat stays accurate under pagination.
      clientService.countScheduledShootsForList(teamId, includeInactive, search, isActiveFilter),
    ]);

    const pagination = {
      total,
      activeCount,
      scheduledShootsTotal,
      limit,
      offset,
      hasMore: offset + limit < total,
    };

    if (cacheable) {
      await cacheClients({ data: clients, pagination }, teamId, includeInactive, limit);
    }

    return NextResponse.json({
      success: true,
      data: clients,
      pagination,
    });
  } catch (error) {
    logger.error("Clients fetch error:", error);
    return apiError(500, "Internal server error");
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;

    if (!hasPermission(userRole, "CREATE_CLIENT")) {
      return NextResponse.json(
        { success: false, error: "You do not have permission to create clients" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const validatedData = createClientSchema.parse(body);

    // Format the data for the service
    const clientData = {
      name: validatedData.name,
      email: validatedData.email,
      company: validatedData.company,
      phone: validatedData.phone,
      address: validatedData.address,
      niche: validatedData.niche,
      teamId: validatedData.teamId,
      pointsOfContact: validatedData.pointsOfContact.map((poc) => ({
        name: poc.name,
        email: poc.email ?? null,
        phone: poc.phone ?? null,
        designation: poc.designation ?? null,
      })),
      invoiceFormat: validatedData.projectType,
      startDate: validatedData.onboardingDate,
      billingCycle: validatedData.billingCycle ?? null,
      monthlyVideoTarget: validatedData.monthlyVideoTarget,
    };

    // A team manager or member adds the client to their own team when they don't pick one
    // (the board and the client's work queues are team-based)
    if (userRole === "TEAM_MANAGER" || userRole === "TEAM_MEMBER") {
      const memberships = await prisma.teamMembership.findMany({
        where: { userId: session.user.id },
        select: { teamId: true },
      });
      if (!clientData.teamId) {
        if (memberships.length === 1) clientData.teamId = memberships[0].teamId;
      } else if (!memberships.some((m) => m.teamId === clientData.teamId)) {
        return NextResponse.json(
          { success: false, error: "You can only add clients to your own team" },
          { status: 403 },
        );
      }
      // A client with no team can't be opened by the person who created it
      if (!clientData.teamId) {
        return NextResponse.json(
          { success: false, error: "Choose which of your teams this client belongs to" },
          { status: 400 },
        );
      }
    } else if (clientData.teamId) {
      // The lookup is org-scoped, so a team id from another org is not found
      const team = await prisma.team.findUnique({
        where: { id: clientData.teamId },
        select: { id: true },
      });
      if (!team) {
        return NextResponse.json(
          { success: false, error: "Team not found" },
          { status: 404 },
        );
      }
    }

    const client = await clientService.create(clientData);

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "client",
      entityId: client.id,
      description: `Created client "${client.name}"${
        client.company ? ` (${client.company})` : ""
      }`,
      metadata: {
        clientId: client.id,
        name: client.name,
        company: client.company,
        teamId: client.teamId,
      },
      newValues: {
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
    await invalidateClientCache(client.teamId || undefined);
    await invalidateDashboardStats(); // Invalidate global overview

    // Publish to Redis for SSE
    try {
      await publish("clients:created", {
        client,
        userId: session.user.id,
      });
      if (client.teamId) {
        await publish(`clients:team:${client.teamId}`, {
          client,
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish client created event:", error);
    }

    return NextResponse.json({
      success: true,
      data: client,
      message: "Client created successfully",
    });
  } catch (error) {
    logger.error("Client creation error:", error);

    if (error instanceof Error && error.name === "ZodError") {
      return apiError(400, "Invalid input data", {
        details: error.message,
      });
    }

    return apiError(
      500,
      error instanceof Error ? error.message : "Internal server error"
    );
  }
}
