import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { getPresignedDownloadUrl } from "@/lib/s3";
import { createActivityLog } from "@/lib/utils/activity-logger";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const clientId = searchParams.get("clientId");
    const shootId = searchParams.get("shootId");
    const type = searchParams.get("type");
    const status = searchParams.get("status");
    const search = searchParams.get("search");

    const where: any = {};
    if (clientId) where.clientId = clientId;
    if (shootId) where.shootId = shootId;
    if (type && type !== "all") where.type = type;
    if (status && status !== "all") where.status = status;
    if (search) where.name = { contains: search, mode: "insensitive" };

    const assets = await prisma.asset.findMany({
      where,
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true } },
        client: { select: { id: true, name: true, company: true } },
        shoot: { select: { id: true, title: true, date: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    // Generate presigned download URLs for each asset
    const assetsWithUrls = await Promise.all(
      assets.map(async (asset) => {
        try {
          const downloadUrl = await getPresignedDownloadUrl(asset.s3Key);
          return { ...asset, downloadUrl };
        } catch {
          return { ...asset, downloadUrl: null };
        }
      }),
    );

    return NextResponse.json({ success: true, data: assetsWithUrls });
  } catch (error) {
    console.error("Assets fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { name, description, s3Key, fileSize, mimeType, type, clientId, shootId } = body;

    if (!name || !s3Key || !fileSize || !mimeType || !type) {
      return NextResponse.json(
        { success: false, error: "Missing required fields" },
        { status: 400 },
      );
    }

    const asset = await prisma.asset.create({
      data: {
        name,
        description,
        s3Key,
        filePath: s3Key,
        fileSize: Number(fileSize),
        mimeType,
        type,
        status: "uploaded",
        uploadedById: session.user.id,
        clientId: clientId || null,
        shootId: shootId || null,
      },
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
        client: { select: { id: true, name: true, company: true } },
        shoot: { select: { id: true, title: true, date: true } },
      },
    });

    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "asset",
      entityId: asset.id,
      description: `Uploaded asset "${asset.name}"`,
      metadata: { assetId: asset.id, type, clientId, shootId },
    });

    const downloadUrl = await getPresignedDownloadUrl(asset.s3Key);

    return NextResponse.json({
      success: true,
      data: { ...asset, downloadUrl },
      message: "Asset uploaded successfully",
    });
  } catch (error) {
    console.error("Asset create error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
