import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/rbac/guard";
import { AWS_S3_BUCKET, deleteS3Object, getPresignedDownloadUrl } from "@/lib/s3";
import { validateUpload, contentDispositionFor } from "@/lib/uploads/validate-upload";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateReelCache } from "@/lib/cache/reels";

export const maxDuration = 300; // 5 min for large video files

const s3 = new S3Client({
  region: process.env.AWS_REGION || "ap-south-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

type RouteContext = { params: Promise<{ id: string }> };

const videoAssetSelect = {
  id: true,
  name: true,
  fileSize: true,
  mimeType: true,
  createdAt: true,
} as const;

// Upload (or replace) the video file attached to a reel.
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const permError = requirePermission(session.user.role, "UPDATE_REEL");
    if (permError) return permError;

    const { id: reelId } = await context.params;
    const reel = await prisma.reel.findUnique({
      where: { id: reelId },
      select: { id: true, clientId: true, shootId: true, videoAssetId: true, topics: true },
    });
    if (!reel) {
      return NextResponse.json({ success: false, error: "Reel not found" }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUpload(file.type, file.size, buffer);
    if (!validation.ok) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }
    if (validation.family !== "video") {
      return NextResponse.json(
        { success: false, error: "Only video files can be attached to a reel" },
        { status: 400 },
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const s3Key = `reel-videos/${reelId}/${Date.now()}_${safeName}`;

    await s3.send(
      new PutObjectCommand({
        Bucket: AWS_S3_BUCKET,
        Key: s3Key,
        Body: buffer,
        ContentType: file.type,
        ContentDisposition: contentDispositionFor(validation.family),
      }),
    );

    const asset = await prisma.asset.create({
      data: {
        name: file.name,
        s3Key,
        filePath: s3Key,
        fileSize: file.size,
        mimeType: file.type,
        type: "video",
        status: "uploaded",
        clientId: reel.clientId,
        shootId: reel.shootId,
        uploadedById: session.user.id,
      },
      select: videoAssetSelect,
    });

    const previousAssetId = reel.videoAssetId;
    const updatedReel = await prisma.reel.update({
      where: { id: reelId },
      data: { videoAssetId: asset.id },
      select: { id: true, clientId: true, shootId: true, videoAssetId: true },
    });

    // Reel videos aren't shared with anything else, so replacing one cleans up the old file.
    if (previousAssetId && previousAssetId !== asset.id) {
      try {
        const previousAsset = await prisma.asset.findUnique({
          where: { id: previousAssetId },
          select: { s3Key: true },
        });
        if (previousAsset) {
          await deleteS3Object(previousAsset.s3Key).catch(() => {});
          await prisma.asset.delete({ where: { id: previousAssetId } }).catch(() => {});
        }
      } catch (error) {
        logger.error("Failed to clean up previous reel video:", error);
      }
    }

    await createActivityLog({
      userId: session.user.id,
      action: "updated",
      entityType: "reel",
      entityId: reelId,
      description: `Uploaded video "${asset.name}" for reel "${reel.topics || reelId}"`,
    });

    await invalidateReelCache(updatedReel.clientId, updatedReel.shootId ?? undefined);
    try {
      await publish("reels:updated", { reel: updatedReel, userId: session.user.id });
      if (updatedReel.shootId) {
        await publish(`reels:shoot:${updatedReel.shootId}`, {
          reel: updatedReel,
          action: "updated",
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish reel video update:", error);
    }

    const downloadUrl = await getPresignedDownloadUrl(s3Key, 300, asset.name, true);

    return NextResponse.json({
      success: true,
      data: { videoAssetId: asset.id, videoAsset: asset, downloadUrl },
    });
  } catch (error) {
    logger.error("Reel video upload error:", error);
    return NextResponse.json({ success: false, error: "Upload failed" }, { status: 500 });
  }
}

// Remove the video attached to a reel.
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const permError = requirePermission(session.user.role, "UPDATE_REEL");
    if (permError) return permError;

    const { id: reelId } = await context.params;
    const reel = await prisma.reel.findUnique({
      where: { id: reelId },
      select: { id: true, clientId: true, shootId: true, videoAssetId: true },
    });
    if (!reel) {
      return NextResponse.json({ success: false, error: "Reel not found" }, { status: 404 });
    }
    if (!reel.videoAssetId) {
      return NextResponse.json({ success: true, data: { videoAssetId: null } });
    }

    const asset = await prisma.asset.findUnique({
      where: { id: reel.videoAssetId },
      select: { s3Key: true },
    });

    await prisma.reel.update({ where: { id: reelId }, data: { videoAssetId: null } });
    if (asset) {
      await deleteS3Object(asset.s3Key).catch(() => {});
      await prisma.asset.delete({ where: { id: reel.videoAssetId } }).catch(() => {});
    }

    await invalidateReelCache(reel.clientId, reel.shootId ?? undefined);
    try {
      if (reel.shootId) {
        await publish(`reels:shoot:${reel.shootId}`, {
          reelId,
          action: "updated",
          userId: session.user.id,
        });
      }
    } catch (error) {
      logger.error("Failed to publish reel video removal:", error);
    }

    return NextResponse.json({ success: true, data: { videoAssetId: null } });
  } catch (error) {
    logger.error("Reel video delete error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
