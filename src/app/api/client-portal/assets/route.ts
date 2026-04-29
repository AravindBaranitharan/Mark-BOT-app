import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const clientAccount = await prisma.clientAccount.findFirst({
      where: { userId: session.user.id },
    });

    if (!clientAccount) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const assets = await prisma.asset.findMany({
      where: {
        clientId: clientAccount.clientId,
        status: "approved",
        isDeliverable: true,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        type: true,
        mimeType: true,
        fileSize: true,
        createdAt: true,
        approvedBy: { select: { name: true } },
        shoot: { select: { title: true, date: true } },
      },
    });

    return NextResponse.json({ success: true, data: assets });
  } catch (error) {
    console.error("[client-portal/assets]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
