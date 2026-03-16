import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getAuthenticatedUser } from "@/lib/auth/mobile-auth";
import { prisma } from "@/lib/db";
import {
  extractRequestMetadata,
  logRequest,
  createErrorResponse,
  createSuccessResponse,
} from "@/lib/utils/request-tracking";

// Mobile-specific shoots endpoint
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

    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const teamId = searchParams.get("teamId");
    const clientId = searchParams.get("clientId");

    // Pagination parameters
    const page = parseInt(searchParams.get("page") || "1");
    const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);
    const skip = (page - 1) * limit;

    // Build where clause
    const where: any = {};

    if (startDate && endDate) {
      where.date = {
        gte: new Date(startDate),
        lte: new Date(endDate),
      };
    }

    if (teamId) {
      where.teamId = teamId;
    }

    if (clientId) {
      where.clientId = clientId;
    }

    // Exclude cancelled and postponed shoots by default (unless explicitly requested)
    const includeCancelled = searchParams.get("includeCancelled") === "true";
    const includePostponed = searchParams.get("includePostponed") === "true";
    
    if (!includeCancelled || !includePostponed) {
      const excludedStatuses: string[] = [];
      if (!includeCancelled) excludedStatuses.push("CANCELLED");
      if (!includePostponed) excludedStatuses.push("POSTPONED");
      
      if (excludedStatuses.length > 0) {
        where.status = {
          notIn: excludedStatuses,
        };
      }
    }

    // Get shoots with pagination
    const [shoots, total] = await Promise.all([
      prisma.shoot.findMany({
        where,
        skip,
        take: limit,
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
        orderBy: {
          date: "asc",
        },
      }),
      prisma.shoot.count({ where }),
    ]);

    return NextResponse.json(
      createSuccessResponse(
        shoots,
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
    logger.error("[Mobile API] Shoots fetch error:", error);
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

