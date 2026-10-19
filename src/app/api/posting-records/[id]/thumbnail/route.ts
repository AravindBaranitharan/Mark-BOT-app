import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { AWS_S3_BUCKET, deleteS3Object } from "@/lib/s3";
import { validateUpload, contentDispositionFor } from "@/lib/uploads/validate-upload";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { requirePostingRecordAccess } from "@/lib/posting-details/access";
import { refreshPostingRecordCaches, toPostingDetailsDto } from "@/lib/posting-details/server";

export const dynamic = "force-dynamic";

const s3 = new S3Client({
  region: process.env.AWS_REGION || "ap-south-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

type RouteContext = { params: Promise<{ id: string }> };

/** A thumbnail is only used by its own posting record, so replacing or removing it cleans up the file. */
async function discardAsset(assetId: string) {
  try {
    const asset = await prisma.asset.findUnique({
      where: { id: assetId },
      select: { s3Key: true },
    });
    if (asset) {
      await deleteS3Object(asset.s3Key).catch(() => {});
      await prisma.asset.delete({ where: { id: assetId } }).catch(() => {});
    }
  } catch (error) {
    logger.error("Failed to clean up posting thumbnail:", error);
  }
}

// POST: upload (or replace) the thumbnail image of a posting record
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: recordId } = await context.params;
    const access = await requirePostingRecordAccess(recordId, "write");
    if ("error" in access) return access.error;
    const { record } = access;

    // Refuse an oversized body before buffering it (25 MB file + multipart overhead)
    const declaredLength = Number(request.headers.get("content-length") ?? 0);
    if (declaredLength > 26 * 1024 * 1024) {
      return NextResponse.json({ success: false, error: "File is too large" }, { status: 413 });
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUpload(file.type, file.size, buffer);
    if (!validation.ok) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }
    if (validation.family !== "image") {
      return NextResponse.json(
        { success: false, error: "The thumbnail must be an image" },
        { status: 400 },
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const s3Key = `posting-thumbnails/${recordId}/${Date.now()}_${safeName}`;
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
        type: "image",
        status: "uploaded",
        clientId: record.clientId,
        uploadedById: access.userId,
      },
      select: { id: true },
    });

    const previousAssetId = record.thumbnailAssetId;
    const updated = await prisma.clientPostingRecord.update({
      where: { id: recordId },
      data: { thumbnailAssetId: asset.id },
      select: {
        id: true,
        clientId: true,
        status: true,
        scheduledDate: true,
        platform: true,
        scheduledTime: true,
        caption: true,
        hashtags: true,
        thumbnailAssetId: true,
      },
    });
    if (previousAssetId && previousAssetId !== asset.id) {
      await discardAsset(previousAssetId);
    }

    await createActivityLog({
      userId: access.userId,
      action: "posting_details_updated",
      entityType: "client_posting_record",
      entityId: recordId,
      description: `Uploaded a thumbnail for a post of client "${record.client.name}"`,
      metadata: { recordId, clientId: record.clientId, changedFields: ["thumbnail"] },
    });
    await refreshPostingRecordCaches(record.clientId);

    return NextResponse.json({ success: true, data: await toPostingDetailsDto(updated) });
  } catch (error) {
    logger.error("Posting thumbnail upload error:", error);
    return NextResponse.json({ success: false, error: "Upload failed" }, { status: 500 });
  }
}

// DELETE: remove the thumbnail image of a posting record
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id: recordId } = await context.params;
    const access = await requirePostingRecordAccess(recordId, "write");
    if ("error" in access) return access.error;
    const { record } = access;

    if (record.thumbnailAssetId) {
      await prisma.clientPostingRecord.update({
        where: { id: recordId },
        data: { thumbnailAssetId: null },
        select: { id: true },
      });
      await discardAsset(record.thumbnailAssetId);

      await createActivityLog({
        userId: access.userId,
        action: "posting_details_updated",
        entityType: "client_posting_record",
        entityId: recordId,
        description: `Removed the thumbnail of a post of client "${record.client.name}"`,
        metadata: { recordId, clientId: record.clientId, changedFields: ["thumbnail"] },
      });
      await refreshPostingRecordCaches(record.clientId);
    }

    return NextResponse.json({
      success: true,
      data: await toPostingDetailsDto({ ...record, thumbnailAssetId: null }),
    });
  } catch (error) {
    logger.error("Posting thumbnail delete error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
