import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { getClientAccountForUser } from "@/lib/client-portal/account";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccountForUser(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const shoots = await prisma.shoot.findMany({
      where: { clientId: account.clientId },
      orderBy: { date: "desc" },
      take: 200,
      select: {
        id: true,
        title: true,
        date: true,
        location: true,
        status: true,
        shootType: true,
        duration: true,
        timeSlot: true,
        team: { select: { name: true } },
        rescheduleRequests: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            originalDate: true,
            requestedDate: true,
            reason: true,
            createdAt: true,
          },
        },
      },
    });

    // A request is open only while the shoot is still scheduled on the original date;
    // after staff postpone, cancel or complete it, it counts as handled.
    const data = shoots.map(({ rescheduleRequests, ...shoot }) => {
      const latest = rescheduleRequests[0] ?? null;
      const isOpen =
        !!latest &&
        shoot.status === "scheduled" &&
        latest.originalDate.getTime() === shoot.date.getTime();
      return { ...shoot, rescheduleRequest: latest, rescheduleOpen: isOpen };
    });

    return NextResponse.json({ shoots: data });
  } catch (error) {
    console.error("[client-portal/shoots GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
