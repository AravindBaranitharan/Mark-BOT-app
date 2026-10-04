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

    // Reels the team has delivered to this client: a delivered date is set,
    // or the status was marked "Delivered". They show on the Deliverables page
    // next to the approved files.
    const reels = await prisma.reel.findMany({
      where: {
        clientId: clientAccount.clientId,
        OR: [
          { deliveredDate: { not: null } },
          { videoStatus: { equals: "delivered", mode: "insensitive" } },
        ],
      },
      orderBy: [
        { deliveredDate: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" },
      ],
      select: {
        id: true,
        topics: true,
        topic: { select: { name: true } },
        videoStatus: true,
        deliveredDate: true,
        postedDate: true,
        link: true,
        videoAssetId: true,
        videoAsset: { select: { name: true, mimeType: true, fileSize: true } },
        shoot: { select: { title: true, date: true } },
        createdAt: true,
      },
    });

    return NextResponse.json({ success: true, data: assets, reels });
  } catch (error) {
    console.error("[client-portal/assets]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
