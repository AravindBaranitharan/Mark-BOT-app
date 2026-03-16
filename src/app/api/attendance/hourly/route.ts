import { NextRequest, NextResponse } from "next/server";
import { startOfDay, endOfDay } from "date-fns";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { apiError } from "@/lib/api-error";
import { publish } from "@/lib/pubsub";

const ALLOWED_SLOT_HOURS = [11, 13, 15, 17, 19];

// GET /api/attendance/hourly?date=YYYY-MM-DD
// Returns a map of slotHour -> checkInAt ISO string for the authenticated user
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date");
    const today = dateParam ? new Date(dateParam) : new Date();
    const dayStart = startOfDay(today);
    const dayEnd = endOfDay(today);

    const rows = await prisma.hourlyCheckIn.findMany({
      where: {
        userId: session.user.id,
        date: {
          gte: dayStart,
          lte: dayEnd,
        },
      },
      orderBy: { slotHour: "asc" },
    });

    const slots: Record<number, string> = {};
    for (const row of rows) {
      slots[row.slotHour] = row.checkInAt.toISOString();
    }

    return NextResponse.json({
      success: true,
      data: slots,
    });
  } catch (error) {
    return apiError(500, "Failed to load hourly check-ins");
  }
}

// POST /api/attendance/hourly
// Body: { slotHour: number }
// Records/updates a check-in time for the given slot for today
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const slotHour = Number(body?.slotHour);
    if (!ALLOWED_SLOT_HOURS.includes(slotHour)) {
      return NextResponse.json(
        { success: false, error: "Invalid slot hour" },
        { status: 400 },
      );
    }

    const now = new Date();
    const todayStart = startOfDay(now);

    const record = await prisma.hourlyCheckIn.upsert({
      where: {
        userId_date_slotHour: {
          userId: session.user.id,
          date: todayStart,
          slotHour,
        },
      },
      create: {
        userId: session.user.id,
        date: todayStart,
        slotHour,
        checkInAt: now,
      },
      update: {
        checkInAt: now,
      },
    });

    // Notify subscribers via Ably/Redis
    try {
      await publish(`attendance:hourly:user:${session.user.id}`, {
        slotHour: record.slotHour,
        checkInAt: record.checkInAt.toISOString(),
      });
    } catch {
      // Non-fatal; logging handled in publish
    }

    return NextResponse.json({
      success: true,
      data: {
        slotHour: record.slotHour,
        checkInAt: record.checkInAt.toISOString(),
      },
    });
  } catch (error) {
    return apiError(500, "Failed to record hourly check-in");
  }
}

