import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { SHOOT_STAGES } from "@/lib/constants/shoot-stages";

// Embedded in an InvoiceItem.description so a completed stage, once billed, is never
// offered again for the same client. No schema change needed to track "already invoiced".
const REF_PATTERN = /\(ref:([a-zA-Z0-9_-]+)\)/;

/**
 * A client's completed shoot stages that have a configured breakage fee and haven't
 * already been billed, for the "Add breakage fees" toggle on the New Invoice form.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasPermission((session.user as any).role, "CREATE_INVOICE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const clientId = new URL(req.url).searchParams.get("clientId");
    if (!clientId) return NextResponse.json({ error: "clientId is required" }, { status: 400 });

    const [stages, fees, existingItems] = await Promise.all([
      prisma.shootStage.findMany({
        where: { status: "completed", shoot: { clientId } },
        include: { shoot: { select: { title: true } } },
        orderBy: { completedAt: "desc" },
      }),
      prisma.stageBreakageFee.findMany(),
      prisma.invoiceItem.findMany({
        where: { invoice: { clientId } },
        select: { description: true },
      }),
    ]);

    const amountByStage = new Map<string, number>(fees.map((f) => [f.stage, Number(f.amount)]));
    const labelByStage = new Map<string, string>(SHOOT_STAGES.map((s) => [s.value, s.label]));
    const billedShootStageIds = new Set(
      existingItems
        .map((i) => i.description.match(REF_PATTERN)?.[1])
        .filter((id): id is string => Boolean(id)),
    );

    const options = stages
      .filter((s) => !billedShootStageIds.has(s.id))
      .map((s) => ({
        shootStageId: s.id,
        stage: s.stage,
        label: labelByStage.get(s.stage) ?? s.stage,
        shootTitle: s.shoot.title,
        completedAt: s.completedAt,
        amount: amountByStage.get(s.stage) ?? 0,
      }))
      .filter((o) => o.amount > 0);

    return NextResponse.json({ success: true, data: { options } });
  } catch (error) {
    console.error("[invoices/breakage-fees GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
