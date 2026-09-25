import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { getPresignedUploadUrl, getS3Key } from "@/lib/s3";
import { isAllowedMimeType } from "@/lib/uploads/validate-upload";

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

    const { filename, mimeType, folder = "assets" } = await request.json();

    if (!filename || !mimeType) {
      return NextResponse.json(
        { success: false, error: "filename and mimeType are required" },
        { status: 400 },
      );
    }

    if (!isAllowedMimeType(mimeType)) {
      return NextResponse.json(
        { success: false, error: `Unsupported file type: ${mimeType}` },
        { status: 400 },
      );
    }

    const s3Key = getS3Key(folder, filename);
    const uploadUrl = await getPresignedUploadUrl(s3Key, mimeType);

    return NextResponse.json({ success: true, uploadUrl, s3Key });
  } catch (error) {
    console.error("Presign error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to generate upload URL" },
      { status: 500 },
    );
  }
}
