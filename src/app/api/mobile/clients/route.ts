import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getAuthenticatedUser } from "@/lib/auth/mobile-auth";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import {
  extractRequestMetadata,
  logRequest,
  createErrorResponse,
  createSuccessResponse,
} from "@/lib/utils/request-tracking";

// Helper function to get client reel counts (for video inventory)
async function getClientReelCounts(
  clientIds: string[]
): Promise<Map<string, number>> {
  const countsMap = new Map<string, number>();

  if (clientIds.length === 0) {
    return countsMap;
  }

  const grouped = await prisma.reel.groupBy({
    by: ["clientId", "videoStatus"],
    where: {
      clientId: {
        in: clientIds,
      },
      videoStatus: {
        not: null,
      },
    },
    _count: {
      _all: true,
    },
  });

  grouped.forEach((group) => {
    if (!group.clientId) return;
    const status = (group.videoStatus || "").toLowerCase();
    const existing = countsMap.get(group.clientId) || 0;

    // Only count "stashed" reels as inventory videos
    if (status === "stashed") {
      countsMap.set(group.clientId, existing + group._count._all);
    } else if (!countsMap.has(group.clientId)) {
      // Initialize with 0 if not already set
      countsMap.set(group.clientId, 0);
    }
  });

  // Ensure all client IDs have an entry (default to 0)
  clientIds.forEach((clientId) => {
    if (!countsMap.has(clientId)) {
      countsMap.set(clientId, 0);
    }
  });

  return countsMap;
}

// Mobile-specific clients endpoint
// Uses JWT token authentication from mobile app
export async function GET(request: NextRequest) {
  const requestId = request.headers.get("X-Request-ID") || undefined;
  const metadata = extractRequestMetadata(request);

  try {
    const user = await getAuthenticatedUser(request);

    if (!user?.id) {
      logRequest(request, metadata);
      return NextResponse.json(
        createErrorResponse("Unauthorized", 401, "UNAUTHORIZED", requestId),
        { status: 401 }
      );
    }

    logRequest(request, metadata, user.id);

    const userRole = user.role as UserRole;

    // Check permissions - same as web app
    if (
      !["DIRECTOR", "PROJECT_MANAGER", "TEAM_MANAGER", "ACCOUNTANT"].includes(
        userRole
      )
    ) {
      return NextResponse.json(
        createErrorResponse(
          "Insufficient permissions",
          403,
          "FORBIDDEN",
          requestId
        ),
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId") || undefined;

    // Pagination parameters
    const page = parseInt(searchParams.get("page") || "1");
    const limit = Math.min(parseInt(searchParams.get("limit") || "100"), 100);

    // Validate pagination
    if (page < 1) {
      return NextResponse.json(
        createErrorResponse(
          "Page must be a positive integer",
          400,
          "VALIDATION_ERROR",
          requestId,
          { page: "Page must be ≥ 1" }
        ),
        { status: 400 }
      );
    }

    if (limit < 1 || limit > 100) {
      return NextResponse.json(
        createErrorResponse(
          "Limit must be between 1 and 100",
          400,
          "VALIDATION_ERROR",
          requestId,
          { limit: "Limit must be between 1 and 100" }
        ),
        { status: 400 }
      );
    }

    // Sorting parameters
    const sortBy = searchParams.get("sortBy") || "name";
    const sortOrder = searchParams.get("sortOrder") || "asc";

    // Validate sorting
    const validSortFields = ["name", "company", "videoInventory"];
    if (!validSortFields.includes(sortBy)) {
      return NextResponse.json(
        createErrorResponse(
          `Invalid sortBy field. Must be one of: ${validSortFields.join(", ")}`,
          400,
          "VALIDATION_ERROR",
          requestId,
          { sortBy: `Must be one of: ${validSortFields.join(", ")}` }
        ),
        { status: 400 }
      );
    }

    if (sortOrder !== "asc" && sortOrder !== "desc") {
      return NextResponse.json(
        createErrorResponse(
          "Invalid sortOrder. Must be 'asc' or 'desc'",
          400,
          "VALIDATION_ERROR",
          requestId,
          { sortOrder: "Must be 'asc' or 'desc'" }
        ),
        { status: 400 }
      );
    }

    // Include inactive clients for Directors and Project Managers
    const includeInactive = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);

    // Build where clause
    const where: any = {
      ...(includeInactive ? {} : { isActive: true }),
      ...(teamId && { teamId }),
    };

    // Get total count for pagination
    const total = await prisma.client.count({ where });

    // Build orderBy clause
    let orderBy: any = {};
    if (sortBy === "videoInventory") {
      // For videoInventory, we'll need to sort after fetching (since it's calculated)
      orderBy = { name: sortOrder }; // Temporary sort, will re-sort after
    } else {
      orderBy = { [sortBy]: sortOrder };
    }

    // Calculate skip for pagination
    const skip = (page - 1) * limit;

    // Fetch clients
    const clients = await prisma.client.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        company: true,
      },
      orderBy,
      skip,
      take: limit,
    });

    // Get client IDs for inventory count calculation
    const clientIds = clients.map((client) => client.id);
    const inventoryCounts = await getClientReelCounts(clientIds);

    // Format clients with video inventory
    const formattedClients = clients.map((client) => {
      const videoInventory = inventoryCounts.get(client.id) || 0;
      return {
        id: client.id,
        name: client.name,
        company: client.company,
        email: client.email,
        videoInventory,
      };
    });

    // Sort by videoInventory if requested (after calculating counts)
    if (sortBy === "videoInventory") {
      formattedClients.sort((a, b) => {
        if (sortOrder === "asc") {
          return a.videoInventory - b.videoInventory;
        } else {
          return b.videoInventory - a.videoInventory;
        }
      });
    }

    return NextResponse.json(
      createSuccessResponse(
        formattedClients,
        requestId,
        {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        }
      )
    );
  } catch (error) {
    logger.error("[Mobile API] Clients fetch error:", error);
    return NextResponse.json(
      createErrorResponse(
        "Internal server error",
        500,
        "INTERNAL_ERROR",
        requestId
      ),
      { status: 500 }
    );
  }
}

