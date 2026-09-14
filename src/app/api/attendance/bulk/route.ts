import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole, AttendanceStatus } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";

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

    // Normalise date to midnight UTC
    const targetDate = new Date(date);
    targetDate.setUTCHours(0, 0, 0, 0);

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

    return NextResponse.json({ success: true, updated, failed, total: targetUserIds.length });
  } catch (error) {
    console.error("[attendance bulk POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
