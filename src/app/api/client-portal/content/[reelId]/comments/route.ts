import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";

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

    // If user is a client, verify reel ownership
    if (clientAccount) {
      const reel = await prisma.reel.findFirst({
        where: { id: reelId, clientId: clientAccount.clientId },
      });
      if (!reel) {
        return NextResponse.json({ error: "Reel not found" }, { status: 404 });
      }
    }

    const isClientComment = !!clientAccount;

    const comment = await prisma.contentComment.create({
      data: {
        content: content.trim(),
        reelId,
        authorId: session.user.id,
        isClientComment,
      },
      include: {
        author: { select: { id: true, name: true, role: true, avatar: true, position: true } },
      },
    });

    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    console.error("[content-comments POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
