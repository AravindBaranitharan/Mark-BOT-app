import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import {
  getCachedCalendarEvents,
  setCachedCalendarEvents,
  invalidateCalendarEventsCache,
} from "@/lib/cache/calendar-events";
import { publish } from "@/lib/pubsub";
import { requirePermission } from "@/lib/rbac/guard";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Portal clients only use /api/client-portal/*
    if (session.user.role === "CLIENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const start = searchParams.get("start");
    const end = searchParams.get("end");

    if (start && end) {
      const cached = await getCachedCalendarEvents(start, end);
      if (cached != null) {
        return NextResponse.json({ success: true, data: cached });
      }
    }

    const events = await prisma.calendarEvent.findMany({
      where: {
        ...(start &&
          end && {
            startDate: {
              gte: new Date(start),
              lte: new Date(end),
            },
          }),
      },
      include: {
        project: {
          include: { client: true },
        },
      },
      orderBy: { startDate: "asc" },
    });

    if (start && end) {
      await setCachedCalendarEvents(start, end, events);
    }

    return NextResponse.json({
      success: true,
      data: events,
    });
  } catch (error) {
    logger.error("Calendar fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const permError = requirePermission(session.user.role, "CREATE_CALENDAR_EVENT");
    if (permError) return permError;

    const body = await request.json();

    const event = await prisma.calendarEvent.create({
      data: {
        title: body.title,
        description: body.description,
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
        type: body.type,
        location: body.location,
        isAllDay: body.isAllDay || false,
        projectId: body.projectId,
      },
      include: {
        project: true,
      },
    });

    await invalidateCalendarEventsCache();
    try {
      await publish("calendar:events", { type: "created", event });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data: event,
      message: "Event created successfully",
    });
  } catch (error) {
    logger.error("Calendar event creation error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
