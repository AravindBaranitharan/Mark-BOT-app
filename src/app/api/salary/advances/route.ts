import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

const salaryAdvanceModel = (prisma as any).salaryAdvance;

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

    const advances = await salaryAdvanceModel.findMany({
      where: userId ? { userId } : {},
      include: {
        user: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true } },
      },
      orderBy: { date: "desc" },
    });

    return NextResponse.json({ success: true, advances });
  } catch (error) {
    console.error("[advances GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role as UserRole;
    if (!hasPermission(role, "MANAGE_SALARY")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const { userId, amount, reason, date, notes } = body;

    if (!userId || !amount || !date) {
      return NextResponse.json({ error: "userId, amount, date required" }, { status: 400 });
    }

    const advance = await salaryAdvanceModel.create({
      data: {
        userId,
        amount: parseFloat(amount),
        reason: reason || null,
        date: new Date(date),
        notes: notes || null,
        approvedById: session.user.id,
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ success: true, advance }, { status: 201 });
  } catch (error) {
    console.error("[advances POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
