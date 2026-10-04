import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { notifyClient } from "@/lib/notifications/notify";
import { sendShootScheduledEmail } from "@/lib/email/service";
import {
  getCachedShoots,
  cacheShoots,
  invalidateShootCache,
} from "@/lib/cache/shoots";
import {
  parseDateLocal,
  parseDateTimeLocal,
  startOfDayLocal,
} from "@/lib/utils";

// GET all shoots (with optional date range filter)
export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    // Portal clients only use /api/client-portal/*
    if (session.user.role === "CLIENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const teamIdParam = searchParams.get("teamId");
    const clientIdParam = searchParams.get("clientId");
    const statusParam = searchParams.get("status");
    const light = searchParams.get("light") === "1" || searchParams.get("minimal") === "1";
    const offset = Math.max(
      parseInt(searchParams.get("offset") || "0", 10) || 0,
      0,
    );

    const where: any = {};

    if (startDate && endDate) {
      where.date = {
        gte: parseDateLocal(startDate),
        lte: parseDateLocal(endDate),
      };
    }

    if (teamIdParam) {
      // A shoot belongs to the team it was booked for. Older and seeded shoots
      // have no team of their own, so they follow their client's team.
      where.OR = [
        { teamId: teamIdParam },
        { teamId: null, client: { teamId: teamIdParam } },
      ];
    }

    if (clientIdParam) {
      where.clientId = clientIdParam;
    }

    if (statusParam) {
      where.status = statusParam;
    }

    // Try cache if we have a date range (calendar view); skip for light/minimal (dashboard) requests
    if (startDate && endDate && !light && offset === 0) {
      const start = new Date(startDate);
      const end = new Date(endDate);
      const year = start.getFullYear();
      const month = start.getMonth() + 1;

      // Only cache if it's a single month
      if (
        start.getMonth() === end.getMonth() &&
        start.getFullYear() === end.getFullYear()
      ) {
        const cachedShoots = await getCachedShoots(
          year,
          month,
          teamIdParam || undefined,
        );
        if (cachedShoots) {
          return NextResponse.json({
            success: true,
            data: cachedShoots,
            cached: true,
          });
        }
      }
    }

    // BACK-04: this used to be a hard `take` with no `skip`/count, so rows
    // beyond the cap silently never appeared. Now real skip/take pagination
    // plus a total count, so callers can tell they're truncated.
    const hasDateRange = Boolean(startDate && endDate);
    const defaultLimit = hasDateRange ? 2000 : 500;
    const limit = Math.min(
      parseInt(searchParams.get("limit") || String(defaultLimit), 10) ||
        defaultLimit,
      hasDateRange ? 5000 : 1000,
    );

    const [rawShoots, total] = await Promise.all([
      prisma.shoot.findMany({
        where,
        take: limit,
        skip: offset,
        include: light
        ? {
            client: {
              select: {
                id: true,
                name: true,
                email: true,
                company: true,
                requiresTopicsApproval: true,
                teamId: true,
                team: { select: { id: true, name: true, color: true } },
              },
            },
            team: {
              select: {
                id: true,
                name: true,
                color: true,
              },
            },
          }
        : {
            client: {
              select: {
                id: true,
                name: true,
                email: true,
                company: true,
                requiresTopicsApproval: true,
                teamId: true,
                team: { select: { id: true, name: true, color: true } },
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

    // Resolve each shoot's effective team: its own, else its client's team, so
    // every screen that groups shoots by team agrees (shoots created without a
    // team would otherwise vanish from their team's page).
    const shoots = rawShoots.map((s) => ({
      ...s,
      teamId: s.teamId ?? s.client?.teamId ?? null,
      team: s.team ?? s.client?.team ?? null,
    }));

    const pagination = {
      total,
      limit,
      offset,
      hasMore: offset + shoots.length < total,
    };

    // Cache if it's a single month (full response only, not light, first page)
    if (startDate && endDate && !light && offset === 0) {
      const start = new Date(startDate);
      const end = new Date(endDate);
      if (
        start.getMonth() === end.getMonth() &&
        start.getFullYear() === end.getFullYear()
      ) {
        const year = start.getFullYear();
        const month = start.getMonth() + 1;
        await cacheShoots(shoots, year, month, teamIdParam || undefined);
      }
    }

    return NextResponse.json({
      success: true,
      data: shoots,
      pagination,
    });
  } catch (error) {
    logger.error("Shoots fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

// POST create new shoot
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

    // Only Directors and Project Managers can create shoots
    if (!hasPermission(userRole, "CREATE_SHOOT")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const {
      date,
      title,
      clientId,
      teamId,
      shootType,
      duration,
      timeSlot,
      videographerTeam,
      location,
      contactPerson,
      notes,
    } = body;

    // Validate required fields
    if (!date || !title || !clientId || !teamId) {
      return NextResponse.json(
        { success: false, error: "Missing required fields" },
        { status: 400 },
      );
    }

    // Check for slot conflicts - parse date in local timezone (IST)
    const shootDate = startOfDayLocal(parseDateTimeLocal(date));

    // Check if a shoot with the same title, client, and date already exists (prevent duplicates)
    const existingDuplicate = await prisma.shoot.findFirst({
      where: {
        title,
        clientId,
        date: {
          gte: shootDate,
          lt: new Date(shootDate.getTime() + 24 * 60 * 60 * 1000),
        },
        status: {
          not: "cancelled", // Allow duplicates if the previous one was cancelled
        },
      },
    });

    if (existingDuplicate) {
      console.warn("⚠️ Duplicate shoot detected:", {
        existingId: existingDuplicate.id,
        title,
        clientId,
        date: shootDate,
      });
      return NextResponse.json(
        {
          success: false,
          error:
            "A shoot with the same title and client already exists for this date",
        },
        { status: 400 },
      );
    }

    const allExistingShoots = await prisma.shoot.findMany({
      where: {
        date: {
          gte: shootDate,
          lt: new Date(shootDate.getTime() + 24 * 60 * 60 * 1000),
        },
      },
    });

    // Filter out cancelled and completed shoots - they don't block new bookings
    const existingShoots = allExistingShoots.filter((s) => {
      const status = String(s.status || "")
        .toLowerCase()
        .trim();
      return status !== "cancelled" && status !== "completed";
    });

    // Log for debugging
    console.log("🔍 Server-side validation:", {
      totalShoots: allExistingShoots.length,
      cancelledShoots: allExistingShoots.filter(
        (s) =>
          String(s.status || "")
            .toLowerCase()
            .trim() === "cancelled",
      ).length,
      completedShoots: allExistingShoots.filter(
        (s) =>
          String(s.status || "")
            .toLowerCase()
            .trim() === "completed",
      ).length,
      activeShoots: existingShoots.length,
      allShoots: allExistingShoots.map((s) => ({
        id: s.id,
        status: s.status,
        duration: s.duration,
        shootType: s.shootType,
        title: s.title,
      })),
      filteredShoots: existingShoots.map((s) => ({
        id: s.id,
        status: s.status,
        duration: s.duration,
        shootType: s.shootType,
        title: s.title,
      })),
    });

    // Validate slot availability
    const conflicts = checkSlotConflicts(
      existingShoots,
      duration,
      timeSlot,
      shootType,
    );

    if (conflicts.hasConflict) {
      return NextResponse.json(
        {
          success: false,
          error: conflicts.message,
          warning: conflicts.warning,
        },
        { status: 400 },
      );
    }

    // Create the shoot - parse date in local timezone (IST)
    const shoot = await prisma.shoot.create({
      data: {
        date: parseDateTimeLocal(date),
        title,
        clientId,
        teamId,
        shootType: shootType || "indoor",
        duration: duration || "full",
        timeSlot: duration === "half" ? timeSlot : null,
        videographerTeam,
        location,
        contactPerson,
        notes,
        status: "scheduled",
      },
      include: {
        client: true,
        team: true,
      },
    });

    // Normalize shoot date to start of day for consistency (local timezone)
    const normalizedShootDate = startOfDayLocal(new Date(shoot.date));

    if (teamId) {
      // Create the shoot stage with due date = shoot date
      await prisma.shootStage.create({
        data: {
          shootId: shoot.id,
          stage: "shoot",
          dueDate: normalizedShootDate,
          status: "not_started",
        },
      });

      // NOTE: Removed automatic deadline creation to prevent duplicate entries on calendar
      // Deadlines should be created manually by users when needed, not automatically when shoots are created
    }

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "shoot",
      entityId: shoot.id,
      description: `Created shoot "${shoot.title}" for ${
        shoot.client.name
      } on ${new Date(shoot.date).toLocaleDateString()}`,
      metadata: {
        shootId: shoot.id,
        clientId: shoot.clientId,
        teamId: shoot.teamId,
        date: shoot.date,
        title: shoot.title,
      },
      newValues: {
        title: shoot.title,
        date: shoot.date,
        status: shoot.status,
        shootType: shoot.shootType,
        duration: shoot.duration,
        timeSlot: shoot.timeSlot,
        location: shoot.location,
        clientId: shoot.clientId,
        teamId: shoot.teamId,
      },
      teamId: shoot.teamId || undefined,
    });

    // Fetch the shoot again with shootStages included for the response
    const shootWithStages = await prisma.shoot.findUnique({
      where: { id: shoot.id },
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
    await invalidateShootCache(new Date(shoot.date));

    // Email team members about the new shoot
    try {
      if (shoot.teamId) {
        const teamMembers = await prisma.teamMembership.findMany({
          where: { teamId: shoot.teamId },
          include: { user: { select: { email: true } } },
        });
        const emails = teamMembers.map((m) => m.user.email).filter(Boolean) as string[];
        if (emails.length > 0) {
          await sendShootScheduledEmail({
            to: emails,
            shootTitle: shoot.title,
            date: new Date(shoot.date).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
            location: shoot.location || undefined,
            clientName: shoot.client.name,
            teamName: shoot.team?.name || undefined,
            contactPerson: shoot.contactPerson || undefined,
          });
        }
      }
    } catch (emailErr) {
      logger.error("Failed to send shoot scheduled email:", emailErr);
    }

    // In-app notification for the client (never blocks the request)
    try {
      const dateStr = new Date(shoot.date).toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
      await notifyClient(shoot.clientId, {
        type: "CALENDAR_CHANGE",
        title: "Shoot booked",
        message: `Your shoot "${shoot.title}" has been booked for ${dateStr}.`,
        link: "/client-portal/calendar",
      });
    } catch (notifyErr) {
      logger.error("Failed to notify client about booked shoot:", notifyErr);
    }

    // Publish to Redis for SSE
    try {
      await publish("shoots:created", {
        shoot: shootWithStages,
        userId: session.user.id,
      });
      if (shoot.teamId) {
        await publish(`shoots:team:${shoot.teamId}`, {
          shoot: shootWithStages,
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish shoot created event:", error);
    }

    return NextResponse.json({
      success: true,
      data: shootWithStages,
      message: "Shoot scheduled successfully",
    });
  } catch (error) {
    logger.error("Shoot creation error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Internal server error",
      },
      { status: 500 },
    );
  }
}

// Helper function to check if a shoot is cancelled
function isCancelledShoot(shoot: any): boolean {
  if (!shoot) return false;
  const status = String(shoot.status || "")
    .toLowerCase()
    .trim();
  return status === "cancelled";
}

// Helper function to check if a shoot is completed
function isCompletedShoot(shoot: any): boolean {
  if (!shoot) return false;
  const status = String(shoot.status || "")
    .toLowerCase()
    .trim();
  return status === "completed";
}

// Helper function to check slot conflicts
// NOTE: All restrictions have been removed - users can book unlimited shoots per day
function checkSlotConflicts(
  existingShoots: any[],
  duration: string,
  timeSlot: string | undefined,
  shootType: string,
) {
  // No restrictions - allow unlimited shoots per day
  console.log("✅ No conflicts - all restrictions removed");
  return { hasConflict: false, message: null, warning: false };
}
