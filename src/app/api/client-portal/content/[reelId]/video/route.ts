import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { getPresignedDownloadUrl } from "@/lib/s3";

export const dynamic = "force-dynamic";

// Resolve a fresh, short-lived viewing URL for a reel's uploaded video.
// Separate from /api/assets/[id]/download's client lockdown (which only
// allows a client's own uploads or approved deliverables) because a reel's
// video is neither — it's the content the client is specifically reviewing.
export async function GET(
  req: Request,
  { params }: { params: Promise<{ reelId: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const clientAccount = await prisma.clientAccount.findFirst({
      where: { userId: session.user.id },
      select: { clientId: true },
    });
    if (!clientAccount) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const { reelId } = await params;
    const reel = await prisma.reel.findFirst({
      where: { id: reelId, clientId: clientAccount.clientId },
      select: {
        videoAsset: { select: { s3Key: true, name: true } },
      },
    });
    if (!reel || !reel.videoAsset) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    // ?download=1 asks for a save-as attachment (Deliverables page); the
    // default stays an inline viewing URL for the review screen.
    const inline = new URL(req.url).searchParams.get("download") !== "1";
    const url = await getPresignedDownloadUrl(
      reel.videoAsset.s3Key,
      300,
      reel.videoAsset.name,
      inline,
    );
    return NextResponse.json(
      { success: true, url },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } },
    );
  } catch (error) {
    console.error("[client-portal/content video]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
