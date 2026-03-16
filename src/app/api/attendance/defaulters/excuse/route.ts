import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { startOfDay, parseISO } from "date-fns";

/**
 * POST /api/attendance/defaulters/excuse
 * Body: { userId: string, date: string } (date YYYY-MM-DD)
 * Records that this person was excused (e.g. prior permission) so they no longer appear in the defaulters list.
 * Only Directors and Project Managers.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role as UserRole;
    if (
      userRole !== UserRole.DIRECTOR &&
      userRole !== UserRole.PROJECT_MANAGER
    ) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const { userId, date: dateStr } = body;
    if (!userId || !dateStr || typeof userId !== "string" || typeof dateStr !== "string") {
      return NextResponse.json(
        { success: false, error: "userId and date (YYYY-MM-DD) required" },
        { status: 400 },
      );
    }

    const date = startOfDay(parseISO(dateStr));
    if (Number.isNaN(date.getTime())) {
      return NextResponse.json(
        { success: false, error: "Invalid date format" },
        { status: 400 },
      );
    }

    await prisma.defaulterExcusal.upsert({
      where: {
        userId_date: { userId, date },
      },
      create: {
        userId,
        date,
        excusedBy: session.user.id,
      },
      update: {
        excusedBy: session.user.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Excusal recorded; they will no longer appear in defaulters for this date.",
    });
  } catch (error) {
    logger.error("Defaulter excuse error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/attendance/defaulters/excuse?userId=...&date=YYYY-MM-DD
 * Removes the excusal so the person appears in the defaulters list again for that date.
 */
export async function DELETE(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role as UserRole;
    if (
      userRole !== UserRole.DIRECTOR &&
      userRole !== UserRole.PROJECT_MANAGER
    ) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const dateStr = searchParams.get("date");
    if (!userId || !dateStr) {
      return NextResponse.json(
        { success: false, error: "userId and date (YYYY-MM-DD) required" },
        { status: 400 },
      );
    }

    const date = startOfDay(parseISO(dateStr));
    if (Number.isNaN(date.getTime())) {
      return NextResponse.json(
        { success: false, error: "Invalid date format" },
        { status: 400 },
      );
    }

    await prisma.defaulterExcusal.deleteMany({
      where: { userId, date },
    });

    return NextResponse.json({
      success: true,
      message: "Excusal removed.",
    });
  } catch (error) {
    logger.error("Defaulter excuse delete error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
