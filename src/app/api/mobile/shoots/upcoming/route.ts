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

// Mobile-specific upcoming shoots endpoint
// Returns shoots for the next N days (default 7)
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
    const days = parseInt(searchParams.get("days") || "7");
    const teamId = searchParams.get("teamId");

    // Calculate date range
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endDate = new Date(today);
    endDate.setDate(today.getDate() + days);
    endDate.setHours(23, 59, 59, 999);

    // Build where clause
    const where: any = {
      date: {
        gte: today,
        lte: endDate,
      },
      // Exclude cancelled and postponed shoots
      status: {
        notIn: ["CANCELLED", "POSTPONED"],
      },
    };

    if (teamId) {
      where.teamId = teamId;
    }

    // Get upcoming shoots
    const shoots = await prisma.shoot.findMany({
      where,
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
      orderBy: {
        date: "asc",
      },
    });

    // Format shoots with time label (similar to web app)
    const formattedShoots = shoots.map((shoot) => {
      const shootDate = new Date(shoot.date);
      let timeLabel = "TBD";

      if (shoot.timeSlot) {
        timeLabel = shoot.timeSlot
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase());
      } else {
        timeLabel = shootDate.toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
        });
      }

      return {
        id: shoot.id,
        title: shoot.title || "Untitled Shoot",
        date: shoot.date,
        timeLabel,
        location: shoot.location || "TBD",
        status: shoot.status,
        clientId: shoot.clientId,
        teamId: shoot.teamId,
        team: shoot.team,
        client: {
          id: shoot.client?.id,
          name: shoot.client?.name || "Unassigned Client",
          email: shoot.client?.email,
          company: shoot.client?.company,
        },
      };
    });

    return NextResponse.json(
      createSuccessResponse(
        {
          shoots: formattedShoots,
          days,
          startDate: today.toISOString(),
          endDate: endDate.toISOString(),
        },
        requestId
      )
    );
  } catch (error) {
    logger.error("[Mobile API] Upcoming shoots fetch error:", error);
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

