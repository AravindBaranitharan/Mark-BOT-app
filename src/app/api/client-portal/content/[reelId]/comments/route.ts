import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { notifyClient, notifyClientTeam } from "@/lib/notifications/notify";

// GET all comments for a reel
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ reelId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { reelId } = await params;

    const clientAccount = await prisma.clientAccount.findFirst({
      where: { userId: session.user.id },
    });
    if (!clientAccount) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    // Verify reel belongs to this client
    const reel = await prisma.reel.findFirst({
      where: { id: reelId, clientId: clientAccount.clientId },
    });
    if (!reel) {
      return NextResponse.json({ error: "Reel not found" }, { status: 404 });
    }

    const comments = await prisma.contentComment.findMany({
      where: { reelId },
      orderBy: { createdAt: "asc" },
      include: {
        author: { select: { id: true, name: true, role: true, avatar: true, position: true } },
      },
    });

    return NextResponse.json({ comments });
  } catch (error) {
    console.error("[content-comments GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST a new comment on a reel
export async function POST(
  req: Request,
  { params }: { params: Promise<{ reelId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { reelId } = await params;
    const { content } = await req.json();

    if (!content?.trim()) {
      return NextResponse.json({ error: "Comment content is required" }, { status: 400 });
    }

    // Allow both CLIENT users (via clientAccount) and internal staff to comment
    const clientAccount = await prisma.clientAccount.findFirst({
      where: { userId: session.user.id },
    });

    // Client: verify reel ownership. Staff: must be allowed to update reels.
    let reel;
    if (clientAccount) {
      reel = await prisma.reel.findFirst({
        where: { id: reelId, clientId: clientAccount.clientId },
        select: { id: true, topics: true, clientId: true },
      });
    } else {
      if (!hasPermission(session.user.role, "UPDATE_REEL")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      reel = await prisma.reel.findUnique({
        where: { id: reelId },
        select: { id: true, topics: true, clientId: true },
      });
      // Team-level roles may only comment on clients of their own teams
      if (
        reel &&
        (session.user.role === "TEAM_MANAGER" || session.user.role === "TEAM_MEMBER")
      ) {
        const client = await prisma.client.findUnique({
          where: { id: reel.clientId },
          select: { teamId: true },
        });
        const membership = client?.teamId
          ? await prisma.teamMembership.findFirst({
              where: { userId: session.user.id, teamId: client.teamId },
              select: { id: true },
            })
          : null;
        if (!membership) reel = null;
      }
    }
    if (!reel) {
      return NextResponse.json({ error: "Reel not found" }, { status: 404 });
    }

    const isClientComment = !!clientAccount;
    const trimmed = content.trim();

    const comment = await prisma.contentComment.create({
      data: {
        content: trimmed,
        reelId,
        authorId: session.user.id,
        isClientComment,
      },
      include: {
        author: { select: { id: true, name: true, role: true, avatar: true, position: true } },
      },
    });

    // Close the loop: notify the other side. Never fail the comment itself.
    try {
      const topic = reel.topics?.trim() || "a video";
      const snippet =
        trimmed.length > 120 ? `${trimmed.slice(0, 117)}...` : trimmed;
      if (isClientComment) {
        if (reel.clientId) {
          await notifyClientTeam(reel.clientId, {
            type: "COMMENT_ADDED",
            title: "New client comment",
            message: `${session.user.name || "Client"} commented on "${topic}": ${snippet}`,
            link: "/client-requests?tab=comments",
          });
        }
      } else {
        // Staff replied: earlier client comments on this reel count as seen
        await prisma.contentComment.updateMany({
          where: { reelId, isClientComment: true, staffSeenAt: null },
          data: { staffSeenAt: new Date() },
        });
        if (reel.clientId) {
          await notifyClient(reel.clientId, {
            type: "COMMENT_ADDED",
            title: "New comment on your video",
            message: `${session.user.name || "Your team"} commented on "${topic}": ${snippet}`,
            link: `/client-portal/content/${reelId}`,
          });
        }
      }
    } catch (notifyError) {
      console.error("[content-comments POST] notify failed", notifyError);
    }

    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    console.error("[content-comments POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
