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

    const reels = await prisma.reel.findMany({
      where: { clientId: clientAccount.clientId },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      include: {
        topic: true,
        shoot: { select: { id: true, title: true, date: true, location: true } },
        videoAsset: { select: { id: true, name: true } },
        contentComments: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { author: { select: { name: true, role: true } } },
        },
      },
    });

    // The editor shows as a name (videoEditor); the staff user id stays internal
    return NextResponse.json({
      reels: reels.map(({ videoEditorId: _videoEditorId, ...reel }) => reel),
    });
  } catch (error) {
    console.error("[client-portal/content]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
