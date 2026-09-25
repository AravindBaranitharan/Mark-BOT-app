import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { AWS_S3_BUCKET, getPresignedDownloadUrl } from "@/lib/s3";
import { publish } from "@/lib/pubsub";
import { invalidateNotificationsCache } from "@/lib/cache/notifications";
import { validateUpload, contentDispositionFor } from "@/lib/uploads/validate-upload";

export const maxDuration = 300; // 5 min for large files

const s3 = new S3Client({
  region: process.env.AWS_REGION || "ap-south-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

function getFileType(mimeType: string): string {
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  return "document";
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    // Portal clients use /api/client-portal/* only
    if (session.user.role === "CLIENT") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const clientId = formData.get("clientId") as string | null;
    const shootId = formData.get("shootId") as string | null;

    if (!file) {
      return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const validation = validateUpload(file.type, file.size, buffer);
    if (!validation.ok) {
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 },
      );
    }

    const timestamp = Date.now();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const s3Key = `assets/${timestamp}_${safeName}`;

    await s3.send(
      new PutObjectCommand({
        Bucket: AWS_S3_BUCKET,
        Key: s3Key,
        Body: buffer,
        ContentType: file.type,
        ContentDisposition: contentDispositionFor(validation.family!),
      }),
    );

    const asset = await prisma.asset.create({
      data: {
        name: file.name,
        s3Key,
        filePath: s3Key,
        fileSize: file.size,
        mimeType: file.type,
        type: getFileType(file.type),
        status: "uploaded",
        uploadedById: session.user.id,
        clientId: clientId || null,
        shootId: shootId || null,
      },
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
        client: { select: { id: true, name: true } },
      },
    });

    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "asset",
      entityId: asset.id,
      description: `Uploaded asset "${asset.name}"`,
    });

    // Notify all Directors and Project Managers to review the new asset
    try {
      const reviewers = await prisma.user.findMany({
        where: { role: { in: ["DIRECTOR", "PROJECT_MANAGER", "TEAM_MANAGER"] }, id: { not: session.user.id } },
        select: { id: true },
      });
      const uploaderName = asset.uploadedBy.name || "A team member";
      const notifTitle = "New Asset Pending Review";
      const notifMessage = `${uploaderName} uploaded "${asset.name}"${asset.client ? ` for ${asset.client.name}` : ""}`;

      await Promise.all(
        reviewers.map(async (reviewer) => {
          const notification = await prisma.notification.create({
            data: { userId: reviewer.id, type: "APPROVAL_REQUESTED", title: notifTitle, message: notifMessage },
          });
          await invalidateNotificationsCache(reviewer.id);
          await publish(`notifications:user:${reviewer.id}`, {
            notification: { ...notification, createdAt: notification.createdAt.toISOString() },
          });
        }),
      );
    } catch (err) {
      console.error("Upload notification error:", err);
    }

    const downloadUrl = await getPresignedDownloadUrl(s3Key);

    return NextResponse.json({ success: true, data: { ...asset, downloadUrl } });
  } catch (error: any) {
    console.error("Upload error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Upload failed" },
      { status: 500 },
    );
  }
}
