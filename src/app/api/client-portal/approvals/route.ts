import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { notifyClientTeam } from "@/lib/notifications/notify";
import { invalidateReelCache } from "@/lib/cache/reels";
import { invalidateTopicsCache } from "@/lib/cache/topics";
import { invalidateClientCache } from "@/lib/cache/clients";

// Reel states where a client can review the video
const REVIEWABLE_REEL_STATUSES = ["in_qc", "stashed", "completed", "delivered"];
// Scripts are visible to the client only once staff explicitly share them (sharedWithClientAt)

async function getClientAccount(userId: string) {
  return prisma.clientAccount.findFirst({
    where: { userId },
    include: {
      client: { select: { id: true, name: true, requiresTopicsApproval: true } },
    },
  });
}

// GET everything awaiting (or already given) client approval
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccount(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }
    const clientId = account.clientId;

    const [topics, scripts, reels] = await Promise.all([
      account.client.requiresTopicsApproval
        ? prisma.topic.findMany({
            where: { shoot: { clientId, status: { not: "cancelled" } } },
            orderBy: { createdAt: "desc" },
            take: 100,
            select: {
              id: true,
              name: true,
              clientApprovalStatus: true,
              clientApprovalNote: true,
              clientApprovedAt: true,
              shoot: { select: { title: true, date: true } },
            },
          })
        : Promise.resolve([]),
      prisma.script.findMany({
        where: { clientId, sharedWithClientAt: { not: null } },
        orderBy: { updatedAt: "desc" },
        take: 100,
        select: {
          id: true,
          title: true,
          content: true,
          version: true,
          platform: true,
          clientApprovalStatus: true,
          clientApprovalNote: true,
          clientApprovedAt: true,
        },
      }),
      prisma.reel.findMany({
        where: { clientId, videoStatus: { in: REVIEWABLE_REEL_STATUSES } },
        orderBy: { updatedAt: "desc" },
        take: 100,
        select: {
          id: true,
          topics: true,
          topic: { select: { name: true } },
          videoStatus: true,
          link: true,
          videoAssetId: true,
          clientApprovalStatus: true,
          clientApprovalNote: true,
          clientApprovedAt: true,
        },
      }),
    ]);

    return NextResponse.json({ topics, scripts, reels });
  } catch (error) {
    console.error("[client-portal/approvals GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST a decision: { entityType: "reel"|"topic"|"script", id, decision: "approved"|"changes_requested", note? }
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccount(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }
    const clientId = account.clientId;

    const { entityType, id, decision, note } = await req.json();
    if (!["reel", "topic", "script"].includes(entityType) || !id) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    if (decision !== "approved" && decision !== "changes_requested") {
      return NextResponse.json({ error: "Invalid decision" }, { status: 400 });
    }
    const cleanNote = typeof note === "string" ? note.trim() : "";
    if (decision === "changes_requested" && !cleanNote) {
      return NextResponse.json(
        { error: "Please describe the changes you would like" },
        { status: 400 },
      );
    }

    const data = {
      clientApprovalStatus: decision,
      clientApprovalNote: cleanNote || null,
      clientApprovedAt: new Date(),
    };

    // Each branch verifies the entity belongs to this client before updating
    let label: string;
    // Staff screens cache reel/topic lists; drop the affected entries so the new status shows
    let staleShootId: string | null = null;
    if (entityType === "reel") {
      const reel = await prisma.reel.findFirst({
        where: { id, clientId, videoStatus: { in: REVIEWABLE_REEL_STATUSES } },
        include: { topic: { select: { name: true } } },
      });
      if (!reel) {
        return NextResponse.json({ error: "Reel not available for review" }, { status: 404 });
      }
      await prisma.reel.update({ where: { id }, data });
      staleShootId = reel.shootId ?? null;
      label = reel.topic?.name || reel.topics || "a video";
    } else if (entityType === "topic") {
      if (!account.client.requiresTopicsApproval) {
        return NextResponse.json({ error: "Topic approval is not enabled" }, { status: 403 });
      }
      const topic = await prisma.topic.findFirst({
        where: { id, shoot: { clientId } },
      });
      if (!topic) {
        return NextResponse.json({ error: "Topic not found" }, { status: 404 });
      }
      await prisma.topic.update({ where: { id }, data });
      staleShootId = topic.shootId ?? null;
      label = topic.name;
    } else {
      const script = await prisma.script.findFirst({
        where: { id, clientId, sharedWithClientAt: { not: null } },
      });
      if (!script) {
        return NextResponse.json({ error: "Script not found" }, { status: 404 });
      }
      await prisma.script.update({ where: { id }, data });
      label = script.title;
    }

    if (entityType === "reel") {
      await invalidateReelCache(clientId, staleShootId);
      await invalidateClientCache(undefined, clientId);
    } else if (entityType === "topic" && staleShootId) {
      await invalidateTopicsCache(staleShootId);
    }

    const approved = decision === "approved";
    try {
      await notifyClientTeam(clientId, {
        type: approved ? "APPROVAL_APPROVED" : "APPROVAL_REJECTED",
        title: approved ? "Client approved" : "Client requested changes",
        message: approved
          ? `${account.client.name} approved ${entityType} "${label}"`
          : `${account.client.name} requested changes on ${entityType} "${label}": ${cleanNote}`,
        link: "/client-requests?tab=approvals",
      });
    } catch (notifyError) {
      console.error("[client-portal/approvals notify]", notifyError);
    }

    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    console.error("[client-portal/approvals POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
