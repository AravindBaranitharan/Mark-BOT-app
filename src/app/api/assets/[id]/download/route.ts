import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { getPresignedDownloadUrl } from "@/lib/s3";
import { canClientAccessAsset } from "@/lib/client-portal/asset-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const inline = request.nextUrl.searchParams.get("inline") === "true";
    const asset = await prisma.asset.findUnique({
      where: { id },
      select: {
        id: true,
        s3Key: true,
        name: true,
        clientId: true,
        uploadedById: true,
        status: true,
        isDeliverable: true,
      },
    });

    if (
      asset &&
      session.user.role === "CLIENT" &&
      !(await canClientAccessAsset(session.user.id, asset))
    ) {
      return NextResponse.json({ success: false, error: "Asset not found" }, { status: 404 });
    }

    if (!asset) {
      return NextResponse.json({ success: false, error: "Asset not found" }, { status: 404 });
    }

    const url = await getPresignedDownloadUrl(asset.s3Key, 300, asset.name, inline);
    return NextResponse.json(
      { success: true, url },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
        },
      },
    );
  } catch (error) {
    console.error("Asset download error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
