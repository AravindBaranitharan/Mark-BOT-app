import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Look up the client account linked to this user
    const clientAccount = await prisma.clientAccount.findFirst({
      where: { userId: session.user.id },
      include: {
        client: {
          include: {
            team: { include: { members: { include: { user: { select: { id: true, name: true, position: true, avatar: true } } } } } },
            shoots: { orderBy: { date: "asc" } },
            reels: { orderBy: { createdAt: "desc" }, take: 5, include: { topic: true } },
            socialMediaManagerAssignment: { include: { manager: { select: { id: true, name: true, position: true, avatar: true } } } },
            designerAssignment: { include: { designer: { select: { id: true, name: true, position: true, avatar: true } } } },
          },
        },
      },
    });

    if (!clientAccount) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const client = clientAccount.client;
    const now = new Date();

    // Compute stats
    const allReels = await prisma.reel.findMany({ where: { clientId: client.id } });
    const totalVideos = allReels.length;
    const postedVideos = allReels.filter((r) => r.videoStatus === "posted" || r.videoStatus === "Posted").length;
    const inProduction = allReels.filter((r) => r.videoStatus && !["posted", "Posted"].includes(r.videoStatus)).length;

    const upcomingShoot = client.shoots
      .filter((s) => new Date(s.date) >= now && s.status === "scheduled")
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0] || null;

    const completedShoots = client.shoots.filter((s) => s.status === "completed").length;

    return NextResponse.json({
      client: {
        id: client.id,
        name: client.name,
        company: client.company,
        niche: client.niche,
        startDate: client.startDate,
        email: client.email,
        phone: client.phone,
      },
      stats: {
        totalVideos,
        postedVideos,
        inProduction,
        completedShoots,
        upcomingShoot,
      },
      team: {
        name: client.team?.name,
        members: client.team?.members.map((m) => ({
          ...m.user,
          role: m.role,
        })) || [],
      },
      socialMediaManager: clientAccount.client.socialMediaManagerAssignment?.manager || null,
      designer: clientAccount.client.designerAssignment?.designer || null,
      recentReels: client.reels.map((r) => ({
        id: r.id,
        topic: r.topic?.name || r.topics || "Untitled",
        videoStatus: r.videoStatus,
        postedDate: r.postedDate,
        link: r.link,
        updatedAt: r.updatedAt,
      })),
    });
  } catch (error) {
    console.error("[client-portal/overview]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
