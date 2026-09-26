import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { getClientAccountForUser } from "@/lib/client-portal/account";
import { notifyClientTeam } from "@/lib/notifications/notify";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccountForUser(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const { id } = await params;
    const { requestedDate, reason } = await req.json();

    const requested = new Date(requestedDate);
    if (!requestedDate || Number.isNaN(requested.getTime())) {
      return NextResponse.json({ error: "A valid preferred date is required" }, { status: 400 });
    }
    if (requested.getTime() <= Date.now()) {
      return NextResponse.json({ error: "Preferred date must be in the future" }, { status: 400 });
    }

    // Must be this client's shoot
    const shoot = await prisma.shoot.findFirst({
      where: { id, clientId: account.clientId },
      include: {
        rescheduleRequests: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!shoot) {
      return NextResponse.json({ error: "Shoot not found" }, { status: 404 });
    }
    if (shoot.status !== "scheduled") {
      return NextResponse.json(
        { error: "Only upcoming scheduled shoots can be rescheduled" },
        { status: 400 },
      );
    }
    if (shoot.date.getTime() <= Date.now()) {
      return NextResponse.json({ error: "This shoot has already started" }, { status: 400 });
    }
    const latest = shoot.rescheduleRequests[0];
    if (
      latest &&
      latest.status === "pending" &&
      latest.originalDate.getTime() === shoot.date.getTime()
    ) {
      return NextResponse.json(
        { error: "A reschedule request is already open for this shoot" },
        { status: 409 },
      );
    }

    const cleanReason = typeof reason === "string" ? reason.trim() : "";
    const request = await prisma.shootRescheduleRequest.create({
      data: {
        shootId: shoot.id,
        clientId: account.clientId,
        originalDate: shoot.date,
        requestedDate: requested,
        reason: cleanReason || null,
      },
    });

    const fmt = (d: Date) =>
      d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    await notifyClientTeam(account.clientId, {
      type: "CALENDAR_CHANGE",
      title: "Reschedule requested",
      message: `${account.client.name} asked to move "${shoot.title}" from ${fmt(shoot.date)} to ${fmt(requested)}${cleanReason ? `: ${cleanReason}` : ""}`,
      link: "/client-requests?tab=reschedules",
    });

    return NextResponse.json({ request }, { status: 201 });
  } catch (error) {
    console.error("[client-portal/shoots reschedule POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
