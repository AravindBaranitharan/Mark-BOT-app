import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole, AttendanceStatus } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { startOfDay, format } from "date-fns";
import { parseDateTimeLocal } from "@/lib/utils";
import { invalidateAttendanceCache } from "@/lib/cache/attendance";
import { publish } from "@/lib/pubsub";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const role = (session.user as any).role as UserRole;
    if (!hasPermission(role, "MANAGE_ATTENDANCE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const { date, status, userIds } = body as {
      date: string;
      status: AttendanceStatus;
      userIds?: string[];
    };

    if (!date || !status) {
      return NextResponse.json({ error: "date and status are required" }, { status: 400 });
    }

    if (!Object.values(AttendanceStatus).includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    // Normalise date to start of day in local timezone (consistent with attendance route)
    const targetDate = startOfDay(parseDateTimeLocal(date));

    // Resolve target users
    let targetUserIds: string[] = userIds && userIds.length > 0 ? userIds : [];
    if (targetUserIds.length === 0) {
      const staff = await prisma.user.findMany({
        where: {
          isActive: true,
          role: { not: UserRole.CLIENT },
        },
        select: { id: true },
      });
      targetUserIds = staff.map((u) => u.id);
    }

    if (targetUserIds.length === 0) {
      return NextResponse.json({ success: true, updated: 0, message: "No users to mark" });
    }

    // Upsert attendance for each user
    const results = await Promise.allSettled(
      targetUserIds.map((uid) =>
        prisma.attendance.upsert({
          where: { userId_date: { userId: uid, date: targetDate } },
          create: { userId: uid, date: targetDate, status },
          update: { status },
        })
      )
    );

    const updated = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.filter((r) => r.status === "rejected").length;

    // Invalidate attendance cache so subsequent queries return fresh data
    await invalidateAttendanceCache();

    // Publish real-time events via Ably
    const dateStr = format(targetDate, "yyyy-MM-dd");
    const monthKey = format(targetDate, "yyyy-MM");
    try {
      await publish(`attendance:${monthKey}`, { bulk: true, date: dateStr, status, count: updated });
      await publish(`attendance:date:${dateStr}`, { bulk: true, date: dateStr, status, count: updated });
      await publish("attendance:all", { bulk: true, date: dateStr, status, count: updated });
    } catch (pubErr) {
      console.error("Failed to publish bulk attendance event:", pubErr);
    }

    return NextResponse.json({
      success: true,
      updated,
      failed,
      total: targetUserIds.length,
      date: dateStr,
    });
  } catch (error) {
    console.error("[attendance bulk POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
