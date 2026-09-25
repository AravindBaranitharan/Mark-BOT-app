import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { notifyClientTeam } from "@/lib/notifications/notify";

// Reel states where a client can review the video
const REVIEWABLE_REEL_STATUSES = ["in_qc", "stashed", "completed", "delivered"];
// Script states shared with the client for approval
const CLIENT_VISIBLE_SCRIPT_STATUSES = ["Final Draft", "Approved"];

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
        where: { clientId, status: { in: CLIENT_VISIBLE_SCRIPT_STATUSES } },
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
    if (entityType === "reel") {
      const reel = await prisma.reel.findFirst({
        where: { id, clientId, videoStatus: { in: REVIEWABLE_REEL_STATUSES } },
        include: { topic: { select: { name: true } } },
      });
      if (!reel) {
        return NextResponse.json({ error: "Reel not available for review" }, { status: 404 });
      }
      await prisma.reel.update({ where: { id }, data });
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
      label = topic.name;
    } else {
      const script = await prisma.script.findFirst({
        where: { id, clientId, status: { in: CLIENT_VISIBLE_SCRIPT_STATUSES } },
      });
      if (!script) {
        return NextResponse.json({ error: "Script not found" }, { status: 404 });
      }
      await prisma.script.update({ where: { id }, data });
      label = script.title;
    }

    const approved = decision === "approved";
    await notifyClientTeam(clientId, {
      type: approved ? "APPROVAL_APPROVED" : "APPROVAL_REJECTED",
      title: approved ? "Client approved" : "Client requested changes",
      message: approved
        ? `${account.client.name} approved ${entityType} "${label}"`
        : `${account.client.name} requested changes on ${entityType} "${label}": ${cleanNote}`,
    });

    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    console.error("[client-portal/approvals POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
