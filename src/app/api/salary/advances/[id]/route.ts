import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

const salaryAdvanceModel = (prisma as any).salaryAdvance;

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role as UserRole;
    if (!hasPermission(role, "MANAGE_SALARY")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const { repaidOn, notes } = body;

    const advance = await salaryAdvanceModel.update({
      where: { id },
      data: {
        ...(repaidOn !== undefined && { repaidOn: repaidOn ? new Date(repaidOn) : null }),
        ...(notes !== undefined && { notes }),
      },
      include: { user: { select: { id: true, name: true } } },
    });

    return NextResponse.json({ success: true, advance });
  } catch (error) {
    console.error("[advance PATCH]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role as UserRole;
    if (!hasPermission(role, "DELETE_SALARY_ADVANCE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    await salaryAdvanceModel.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[advance DELETE]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
