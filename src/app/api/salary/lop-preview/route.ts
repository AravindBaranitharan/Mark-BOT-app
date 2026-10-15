import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { isOwnedByCallerOrg } from "@/lib/db/assert-owned";
import { getLeaveSummary } from "@/lib/salary/leave-summary";
import { LOP_DAYS_IN_MONTH, parseSalaryAmount } from "@/lib/salary/lop";

export const dynamic = "force-dynamic";

// GET /api/salary/lop-preview?userId=&year=&month=
// Leave taken, paid allowance and LOP days for one staff member and month, plus
// the monthly salary on their profile. The salary form combines this with the
// amounts typed in to show the breakdown before saving.
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const role = (session.user as any).role as UserRole;
    if (!hasPermission(role, "MANAGE_SALARY")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    const year = parseInt(searchParams.get("year") || "", 10);
    const month = parseInt(searchParams.get("month") || "", 10);

    if (!userId || !Number.isInteger(year) || !Number.isInteger(month)) {
      return NextResponse.json(
        { error: "userId, year and month are required" },
        { status: 400 },
      );
    }
    if (month < 1 || month > 12 || year < 2000 || year > 2100) {
      return NextResponse.json(
        { error: "month must be 1-12 and year 2000-2100" },
        { status: 400 },
      );
    }
    if (!(await isOwnedByCallerOrg("user", userId))) {
      return NextResponse.json({ error: "Staff member not found" }, { status: 404 });
    }

    const [user, leave, existing] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { salary: true },
      }),
      getLeaveSummary(prisma, userId, year, month),
      (prisma as any).salaryRecord.findUnique({
        where: { userId_year_month: { userId, year, month } },
        select: { lopDays: true, lopDeduction: true },
      }) as Promise<{ lopDays: number; lopDeduction: unknown } | null>,
    ]);

    return NextResponse.json({
      success: true,
      data: {
        ...leave,
        monthlySalary: parseSalaryAmount(user?.salary),
        divisor: LOP_DAYS_IN_MONTH,
        // A saved record whose LOP a Director waived (LOP days kept, deduction zero). The form
        // starts from this so re-saving doesn't silently put the deduction back.
        lopWaived:
          existing != null && Number(existing.lopDays) > 0 && Number(existing.lopDeduction) === 0,
      },
    });
  } catch (error) {
    console.error("[salary lop-preview GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
