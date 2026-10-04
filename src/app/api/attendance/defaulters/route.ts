import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import {
  startOfMonth,
  endOfMonth,
  format,
  startOfDay,
  endOfDay,
  isWithinInterval,
  parseISO,
  eachDayOfInterval,
} from "date-fns";

const SLOT_HOURS = [11, 13, 15, 17, 19];

/**
 * GET /api/attendance/defaulters?month=YYYY-MM
 * GET /api/attendance/defaulters?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 *   (use the same day twice for a single day)
 * Returns list of check-in defaulters for the given month or date range,
 * limited to today and earlier.
 * Only Directors and Project Managers.
 * Excludes staff on approved leave or marked ABSENT/LEAVE (loss of pay) for that day.
 * Defaulter = expected to work that day but: no attendance record, or has record but missing login/logout.
 */
export async function GET(request: NextRequest) {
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
    const monthParam = searchParams.get("month"); // YYYY-MM
    let start: Date;
    let end: Date;

    if (monthParam) {
      try {
        const [y, m] = monthParam.split("-").map(Number);
        if (!y || !m || m < 1 || m > 12) throw new Error("Invalid month");
        start = startOfMonth(new Date(y, m - 1, 1));
        end = endOfMonth(new Date(y, m - 1, 1));
      } catch (e) {
        return NextResponse.json(
          { success: false, error: "Invalid month (use YYYY-MM)" },
          { status: 400 },
        );
      }
    } else {
      const startStr = searchParams.get("startDate");
      const endStr = searchParams.get("endDate");
      if (!startStr || !endStr) {
        return NextResponse.json(
          { success: false, error: "month or startDate+endDate required" },
          { status: 400 },
        );
      }
      start = startOfDay(parseISO(startStr));
      end = endOfDay(parseISO(endStr));
    }

    // Defaulters are for days that have started: today and earlier. A future
    // day has no attendance yet, so every staff member would show up as a
    // defaulter. (This used to be inverted: it dropped everything before
    // tomorrow, so today and past days could never be listed.)
    const todayEnd = endOfDay(new Date());
    if (start > todayEnd) {
      return NextResponse.json({ success: true, data: [] });
    }
    if (end > todayEnd) {
      end = todayEnd;
    }

    // Active staff (exclude CLIENT)
    const staff = await prisma.user.findMany({
      where: {
        isActive: true,
        role: { not: UserRole.CLIENT },
      },
      select: { id: true, name: true, email: true },
    });
    const staffIds = new Set(staff.map((s) => s.id));

    // Approved leave in range: for each day, which userIds are on leave
    const approvedLeave = await prisma.leaveRequest.findMany({
      where: {
        status: "APPROVED",
        startDate: { lte: end },
        endDate: { gte: start },
      },
      select: { userId: true, startDate: true, endDate: true },
    });

    const daysInRange = eachDayOfInterval({ start, end });
    const onLeaveByDay = new Map<string, Set<string>>(); // dateKey -> Set<userId>
    for (const day of daysInRange) {
      const dateKey = format(day, "yyyy-MM-dd");
      const set = new Set<string>();
      for (const lv of approvedLeave) {
        const leaveStart = startOfDay(lv.startDate);
        const leaveEnd = endOfDay(lv.endDate);
        if (isWithinInterval(day, { start: leaveStart, end: leaveEnd })) {
          set.add(lv.userId);
        }
      }
      onLeaveByDay.set(dateKey, set);
    }

    // Excusals in range (prior permission – exclude these from defaulters list)
    const excusals = await prisma.defaulterExcusal.findMany({
      where: {
        date: { gte: start, lte: end },
      },
      select: { userId: true, date: true },
    });
    const excusedSet = new Set(
      excusals.map((e) => `${e.userId}_${format(e.date, "yyyy-MM-dd")}`),
    );

    // All attendance in range (all users)
    const attendances = await prisma.attendance.findMany({
      where: {
        date: { gte: start, lte: end },
        user: { isActive: true },
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ date: "asc" }, { userId: "asc" }],
    });

    // Hourly check-ins in range
    const hourlyCheckIns = await prisma.hourlyCheckIn.findMany({
      where: {
        date: { gte: start, lte: end },
      },
      orderBy: [{ date: "asc" }, { userId: "asc" }, { slotHour: "asc" }],
    });

    const hourlyByUserDate = new Map<string, Record<number, Date>>(); // "userId_dateKey" -> { slotHour -> checkInAt }
    for (const h of hourlyCheckIns) {
      const dateKey = format(h.date, "yyyy-MM-dd");
      const key = `${h.userId}_${dateKey}`;
      if (!hourlyByUserDate.has(key)) hourlyByUserDate.set(key, {});
      hourlyByUserDate.get(key)![h.slotHour] = h.checkInAt;
    }

    // Build defaulters: for each day, for each staff, if not on leave and not ABSENT/LEAVE then check if defaulter
    const defaulters: {
      date: string;
      dateDisplay: string;
      userId: string;
      userName: string;
      userEmail: string | null;
      login: string | null;
      logout: string | null;
      hours: string | null;
      checkIn1: string | null;
      checkIn2: string | null;
      checkIn3: string | null;
      checkIn4: string | null;
      checkIn5: string | null;
    }[] = [];

    const attendanceByUserDate = new Map<string, typeof attendances[0]>(); // "userId_dateKey" -> attendance
    for (const a of attendances) {
      const dateKey = format(a.date, "yyyy-MM-dd");
      attendanceByUserDate.set(`${a.userId}_${dateKey}`, a);
    }

    for (const day of daysInRange) {
      const dateKey = format(day, "yyyy-MM-dd");
      const onLeave = onLeaveByDay.get(dateKey) ?? new Set<string>();

      for (const user of staff) {
        if (onLeave.has(user.id)) continue;
        if (excusedSet.has(`${user.id}_${dateKey}`)) continue;

        const att = attendanceByUserDate.get(`${user.id}_${dateKey}`);

        // If they have ABSENT or LEAVE (loss of pay) for this day, exclude from defaulters
        if (att && (att.status === "ABSENT" || att.status === "LEAVE")) continue;

        // Expected to work this day. Defaulter if: no record, or (PRESENT/WFH and missing login or logout)
        const isDefaulter = !att
          ? true
          : (att.status === "PRESENT" || att.status === "WORK_FROM_HOME") &&
            (!att.checkInTime || !att.checkOutTime);

        if (!isDefaulter) continue;

        const login = att?.checkInTime
          ? format(new Date(att.checkInTime), "h:mm a")
          : null;
        const logout = att?.checkOutTime
          ? format(new Date(att.checkOutTime), "h:mm a")
          : null;
        let hours: string | null = null;
        if (att?.checkInTime && att?.checkOutTime) {
          const mins =
            (new Date(att.checkOutTime).getTime() -
              new Date(att.checkInTime).getTime()) /
            60000;
          const h = Math.floor(mins / 60);
          const m = Math.round(mins % 60);
          hours = `${h}h ${m}m`;
        }

        const hkey = `${user.id}_${dateKey}`;
        const slots = hourlyByUserDate.get(hkey) ?? {};
        const slotToTime = (hour: number) => {
          const d = slots[hour];
          return d ? format(new Date(d), "h:mm a") : null;
        };

        defaulters.push({
          date: dateKey,
          dateDisplay: format(day, "MMM d, yyyy"),
          userId: user.id,
          userName: user.name ?? user.email ?? "Unknown",
          userEmail: user.email ?? null,
          login,
          logout,
          hours,
          checkIn1: slotToTime(11),
          checkIn2: slotToTime(13),
          checkIn3: slotToTime(15),
          checkIn4: slotToTime(17),
          checkIn5: slotToTime(19),
        });
      }
    }

    // Sort by date desc, then name
    defaulters.sort((a, b) => {
      const d = b.date.localeCompare(a.date);
      if (d !== 0) return d;
      return a.userName.localeCompare(b.userName);
    });

    return NextResponse.json({
      success: true,
      data: defaulters,
    });
  } catch (error) {
    logger.error("Attendance defaulters fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
