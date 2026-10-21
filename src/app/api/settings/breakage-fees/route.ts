import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import { SHOOT_STAGES, SHOOT_STAGE_VALUES } from "@/lib/constants/shoot-stages";

/**
 * Mock, editable per-stage breakage fee config for the Settings → Fees tab.
 * Director-only, matching that page. Not read by any invoicing/billing logic yet.
 */
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "DIRECTOR") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const rows = await prisma.stageBreakageFee.findMany();
    const amountByStage = new Map(rows.map((r) => [r.stage, Number(r.amount)]));

    const fees = SHOOT_STAGES.map((s) => ({
      stage: s.value,
      label: s.label,
      amount: amountByStage.get(s.value) ?? 0,
    }));

    return NextResponse.json({ success: true, data: { fees } });
  } catch (error) {
    console.error("[settings/breakage-fees GET]", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "DIRECTOR") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const ctx = await getTenantContext();
    if (!ctx?.organizationId) {
      return NextResponse.json({ success: false, error: "No organization" }, { status: 403 });
    }

    const body = await req.json();
    const fees = body?.fees;
    if (!Array.isArray(fees)) {
      return NextResponse.json({ success: false, error: "fees must be an array" }, { status: 400 });
    }

    for (const fee of fees) {
      if (!SHOOT_STAGE_VALUES.includes(fee?.stage)) {
        return NextResponse.json(
          { success: false, error: `Unknown stage: ${fee?.stage}` },
          { status: 400 },
        );
      }
      const amount = Number(fee?.amount);
      if (!Number.isFinite(amount) || amount < 0) {
        return NextResponse.json(
          { success: false, error: `Invalid amount for stage: ${fee.stage}` },
          { status: 400 },
        );
      }
    }

    await Promise.all(
      fees.map((fee) =>
        prisma.stageBreakageFee.upsert({
          where: { organizationId_stage: { organizationId: ctx.organizationId!, stage: fee.stage } },
          create: { organizationId: ctx.organizationId!, stage: fee.stage, amount: Number(fee.amount) },
          update: { amount: Number(fee.amount) },
        }),
      ),
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[settings/breakage-fees PUT]", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
