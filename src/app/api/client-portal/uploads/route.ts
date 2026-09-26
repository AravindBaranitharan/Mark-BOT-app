import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { AWS_S3_BUCKET } from "@/lib/s3";
import { getClientAccountForUser } from "@/lib/client-portal/account";
import { notifyClientTeam } from "@/lib/notifications/notify";
import { createActivityLog } from "@/lib/utils/activity-logger";
import {
  validateUpload,
  contentDispositionFor,
} from "@/lib/uploads/validate-upload";

export const maxDuration = 300;

// Kept at nginx client_max_body_size (50M) so oversized files fail with a clear message.
const MAX_CLIENT_UPLOAD_BYTES = 50 * 1024 * 1024;
const CATEGORIES = ["brand_asset", "reference"] as const;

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

const uploadSelect = {
  id: true,
  name: true,
  description: true,
  type: true,
  mimeType: true,
  fileSize: true,
  status: true,
  clientCategory: true,
  createdAt: true,
} as const;

// GET the files this client has sent to the team
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccountForUser(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const uploads = await prisma.asset.findMany({
      where: {
        clientId: account.clientId,
        uploadedById: session.user.id,
        clientCategory: { not: null },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: uploadSelect,
    });

    return NextResponse.json({ uploads });
  } catch (error) {
    console.error("[client-portal/uploads GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST multipart: file, category ("brand_asset" | "reference"), note (optional)
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccountForUser(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const category = String(formData.get("category") || "reference");
    const note = String(formData.get("note") || "").trim();

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (!(CATEGORIES as readonly string[]).includes(category)) {
      return NextResponse.json({ error: "Invalid category" }, { status: 400 });
    }
    if (file.size > MAX_CLIENT_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File exceeds the 50MB limit" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUpload(file.type, file.size, buffer);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    // Client id is server-derived, never taken from the request
    const s3Key = `client-uploads/${account.clientId}/${Date.now()}_${safeName}`;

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
        description: note || null,
        s3Key,
        filePath: s3Key,
        fileSize: file.size,
        mimeType: file.type,
        type: getFileType(file.type),
        status: "uploaded",
        clientCategory: category,
        uploadedById: session.user.id,
        clientId: account.clientId,
      },
      select: uploadSelect,
    });

    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "asset",
      entityId: asset.id,
      description: `Client ${account.client.name} uploaded "${asset.name}"`,
    });

    await notifyClientTeam(account.clientId, {
      type: "APPROVAL_REQUESTED",
      title: "New file from client",
      message: `${account.client.name} shared ${category === "brand_asset" ? "a brand asset" : "a reference"}: "${asset.name}"${note ? ` (${note})` : ""}`,
      link: "/client-requests?tab=uploads",
    });

    return NextResponse.json({ upload: asset }, { status: 201 });
  } catch (error) {
    console.error("[client-portal/uploads POST]", error);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
