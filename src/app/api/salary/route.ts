import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";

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
    const { userId, year, month, baseSalary, advances = 0, deductions = 0, paidOn, notes } = body;

    if (!userId || !year || !month || baseSalary === undefined) {
      return NextResponse.json({ error: "userId, year, month, baseSalary required" }, { status: 400 });
    }

    const netSalary = parseFloat(baseSalary) - parseFloat(advances) - parseFloat(deductions);

    const record = await salaryRecordModel.upsert({
      where: { userId_year_month: { userId, year: parseInt(year), month: parseInt(month) } },
      create: {
        userId,
        year: parseInt(year),
        month: parseInt(month),
        baseSalary: parseFloat(baseSalary),
        advances: parseFloat(advances),
        deductions: parseFloat(deductions),
        netSalary,
        paidOn: paidOn ? new Date(paidOn) : null,
        notes: notes || null,
      },
      update: {
        baseSalary: parseFloat(baseSalary),
        advances: parseFloat(advances),
        deductions: parseFloat(deductions),
        netSalary,
        paidOn: paidOn ? new Date(paidOn) : null,
        notes: notes || null,
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    return NextResponse.json({ success: true, record }, { status: 201 });
  } catch (error) {
    console.error("[salary POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
