import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { isOwnedByCallerOrg } from "@/lib/db/assert-owned";
import { getLeaveSummary } from "@/lib/salary/leave-summary";
import { computeLop, isFutureMonth } from "@/lib/salary/lop";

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
    // `applyLop: false` waives the LOP for the month (Directors only); `applyLop: true`
    // switches a waived month back on. Leaving it out keeps whatever the record has.
    const { userId, paidOn } = body;
    const explicitWaive = body.applyLop === false || body.applyLop === "false";
    // The form always sends applyLop (default on), so only a Director's "apply" counts as a decision
    const explicitApply = (body.applyLop === true || body.applyLop === "true") && role === UserRole.DIRECTOR;
    // The notes box may echo back the "LOP waived" line we added earlier; it's re-added below
    const notes =
      typeof body.notes === "string"
        ? body.notes.replace(/(\s-\s)?LOP waived \(\d+ days?\)/g, "").trim()
        : body.notes;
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
    // A future month has no attendance yet: saving it would snapshot zero LOP
    // and a later re-save would change it. The current month (India time) is fine.
    if (isFutureMonth(year, month)) {
      return NextResponse.json(
        { error: "Cannot generate a salary record for a future month" },
        { status: 400 },
      );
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
    if (explicitWaive && role !== UserRole.DIRECTOR) {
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
      select: { paidOn: true, lopDays: true, lopDeduction: true },
    });
    if (existing?.paidOn && role !== UserRole.DIRECTOR) {
      return NextResponse.json(
        { error: "This salary record is already marked paid. Ask a Director to correct it." },
        { status: 409 },
      );
    }

    // A Director's waiver is stored as LOP days with a zero deduction. A later save that
    // doesn't mention it (an Accountant can't see the toggle) must not silently re-apply LOP.
    const existingWaived =
      existing != null && Number(existing.lopDays) > 0 && Number(existing.lopDeduction) === 0;
    const waiveLop = explicitWaive || (existingWaived && !explicitApply);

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

    const include = { user: { select: { id: true, name: true, email: true } } };
    const where = { userId_year_month: { userId, year, month } };
    let record;

    if (role === UserRole.DIRECTOR) {
      record = await salaryRecordModel.upsert({
        where,
        create: { userId, year, month, ...data },
        update: data,
        include,
      });
    } else {
      // The paid check above is a read, so a Director could mark the record paid
      // before this write lands. Make the write itself conditional on paidOn being
      // null so a non-Director can never overwrite a paid record.
      const alreadyPaid = () =>
        NextResponse.json(
          { error: "This salary record is already marked paid. Ask a Director to correct it." },
          { status: 409 },
        );
      const retry = () =>
        NextResponse.json(
          { error: "This salary record was changed by someone else. Reload and try again." },
          { status: 409 },
        );

      if (existing) {
        const { count } = await salaryRecordModel.updateMany({
          where: { userId, year, month, paidOn: null },
          data,
        });
        if (count === 0) {
          // Either marked paid in the meantime or deleted: tell the two apart
          const current = await salaryRecordModel.findUnique({
            where,
            select: { paidOn: true },
          });
          return current?.paidOn ? alreadyPaid() : retry();
        }
      } else {
        try {
          await salaryRecordModel.create({ data: { userId, year, month, ...data } });
        } catch (err: any) {
          // Someone created the record after our read
          if (err?.code === "P2002") return retry();
          throw err;
        }
      }

      record = await salaryRecordModel.findUnique({ where, include });
      if (!record) return retry();
    }

    return NextResponse.json({ success: true, record, breakdown }, { status: 201 });
  } catch (error) {
    console.error("[salary POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
