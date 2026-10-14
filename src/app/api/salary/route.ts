import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { isOwnedByCallerOrg } from "@/lib/db/assert-owned";
import { getLeaveSummary } from "@/lib/salary/leave-summary";
import { computeLop } from "@/lib/salary/lop";

export const dynamic = "force-dynamic";

const salaryRecordModel = (prisma as any).salaryRecord;
const salaryAdvanceModel = (prisma as any).salaryAdvance;

// GET /api/salary?userId=&year=&month=  — salary records for a user or all staff
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role as UserRole;
    if (role !== UserRole.DIRECTOR && role !== UserRole.ACCOUNTANT) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    const year = searchParams.get("year") ? parseInt(searchParams.get("year")!) : new Date().getFullYear();
    // BACK-03: neither query had a ceiling — add a bounded take (records are
    // naturally small per user/year, but "all staff, all months" has no cap).
    const limit = Math.min(
      parseInt(searchParams.get("limit") || "1000", 10) || 1000,
      2000,
    );

    const where: any = { year };
    if (userId) where.userId = userId;

    const records = await salaryRecordModel.findMany({
      where,
      include: { user: { select: { id: true, name: true, email: true, salary: true, position: true } } },
      orderBy: [{ year: "desc" }, { month: "desc" }],
      take: limit,
    });

    // Also fetch advances for the same users
    const advWhere: any = {};
    if (userId) advWhere.userId = userId;
    const advances = await salaryAdvanceModel.findMany({
      where: advWhere,
      include: { user: { select: { id: true, name: true } } },
      orderBy: { date: "desc" },
      take: limit,
    });

    return NextResponse.json({ success: true, records, advances });
  } catch (error) {
    console.error("[salary GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/salary — create a monthly salary record
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role as UserRole;
    if (!hasPermission(role, "MANAGE_SALARY")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    // `deductions` is the manual "other deductions" amount. Loss-of-Pay is
    // calculated here from attendance, so the client can't set or skew it.
    // `applyLop: false` waives the LOP for the month (Directors only).
    const { userId, paidOn, notes } = body;
    const waiveLop = body.applyLop === false || body.applyLop === "false";
    const year = Number(body.year);
    const month = Number(body.month);
    const amount = (v: unknown) =>
      v === undefined || v === null || v === ""
        ? NaN
        : typeof v === "number" || typeof v === "string"
          ? Number(v)
          : NaN;
    const base = amount(body.baseSalary);
    const advances = body.advances === undefined || body.advances === "" ? 0 : amount(body.advances);
    const otherDeductions = body.deductions === undefined || body.deductions === "" ? 0 : amount(body.deductions);

    if (!userId || typeof userId !== "string" || body.baseSalary === undefined) {
      return NextResponse.json({ error: "userId, year, month, baseSalary required" }, { status: 400 });
    }
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return NextResponse.json({ error: "year must be between 2000 and 2100" }, { status: 400 });
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return NextResponse.json({ error: "month must be between 1 and 12" }, { status: 400 });
    }
    // 1e9 keeps every amount well inside the DECIMAL column
    if (![base, advances, otherDeductions].every((n) => Number.isFinite(n) && n >= 0 && n < 1e9)) {
      return NextResponse.json(
        { error: "baseSalary, advances and deductions must be non-negative numbers" },
        { status: 400 },
      );
    }
    const paidOnDate = paidOn ? new Date(paidOn) : null;
    if (paidOnDate && Number.isNaN(paidOnDate.getTime())) {
      return NextResponse.json({ error: "paidOn is not a valid date" }, { status: 400 });
    }
    if (waiveLop && role !== UserRole.DIRECTOR) {
      return NextResponse.json({ error: "Only a Director can waive Loss of Pay" }, { status: 403 });
    }
    if (!(await isOwnedByCallerOrg("user", userId))) {
      return NextResponse.json({ error: "Staff member not found" }, { status: 404 });
    }

    // LOP is recalculated from live attendance, so re-saving a record that has
    // already been paid would silently change its amount. Only a Director may
    // correct a paid record (e.g. wrong amount or date).
    const existing = await salaryRecordModel.findUnique({
      where: { userId_year_month: { userId, year, month } },
      select: { paidOn: true },
    });
    if (existing?.paidOn && role !== UserRole.DIRECTOR) {
      return NextResponse.json(
        { error: "This salary record is already marked paid. Ask a Director to correct it." },
        { status: 409 },
      );
    }

    const leave = await getLeaveSummary(prisma, userId, year, month);
    const breakdown = computeLop({
      monthlySalary: base,
      lopDays: waiveLop ? 0 : leave.lopDays,
      advances,
      otherDeductions,
    });
    if (breakdown.netSalary < 0) {
      return NextResponse.json(
        { error: "Deductions and advances exceed the salary for this month" },
        { status: 400 },
      );
    }

    // Leave a trace on the record when LOP was waived
    const noteText = [
      notes,
      waiveLop && leave.lopDays > 0
        ? `LOP waived (${leave.lopDays} day${leave.lopDays === 1 ? "" : "s"})`
        : null,
    ]
      .filter(Boolean)
      .join(" - ");

    const data = {
      baseSalary: breakdown.monthlySalary,
      advances: breakdown.advances,
      deductions: breakdown.totalDeductions,
      netSalary: breakdown.netSalary,
      leavesTaken: leave.totalLeaves,
      // Keep the real LOP days even when waived (lopDays > 0 with lopDeduction 0
      // reads as a waiver in reports)
      lopDays: leave.lopDays,
      lopDeduction: breakdown.lopDeduction,
      paidOn: paidOnDate,
      notes: noteText || null,
    };

    const record = await salaryRecordModel.upsert({
      where: { userId_year_month: { userId, year, month } },
      create: { userId, year, month, ...data },
      update: data,
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    return NextResponse.json({ success: true, record, breakdown }, { status: 201 });
  } catch (error) {
    console.error("[salary POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
