import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { getPresignedDownloadUrl, s3ObjectExists } from "@/lib/s3";
import { createActivityLog } from "@/lib/utils/activity-logger";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    // Portal clients use /api/client-portal/* only
    if (session.user.role === "CLIENT") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const clientId = searchParams.get("clientId");
    const shootId = searchParams.get("shootId");
    const type = searchParams.get("type");
    const status = searchParams.get("status");
    const search = searchParams.get("search");
    const source = searchParams.get("source");

    const where: any = {};
    // source=client -> only files uploaded by clients through the portal
    if (source === "client") where.clientCategory = { not: null };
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

    // Check S3 existence and generate presigned URLs; auto-delete orphaned DB records
    const results = await Promise.all(
      assets.map(async (asset) => {
        const exists = await s3ObjectExists(asset.s3Key);
        if (!exists) return { id: asset.id, missing: true as const };
        try {
          const downloadUrl = await getPresignedDownloadUrl(asset.s3Key);
          return { ...asset, downloadUrl, missing: false as const };
        } catch {
          return { ...asset, downloadUrl: null, missing: false as const };
        }
      }),
    );

    const orphanIds = results.filter((r) => r.missing).map((r) => r.id);
    if (orphanIds.length > 0) {
      await prisma.asset.deleteMany({ where: { id: { in: orphanIds } } });
    }

    const assetsWithUrls = results.filter((r) => !r.missing);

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
