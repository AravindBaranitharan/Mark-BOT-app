import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { deleteS3Object, getPresignedDownloadUrl } from "@/lib/s3";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateNotificationsCache } from "@/lib/cache/notifications";
import { hasPermission } from "@/lib/rbac/guard";
import { canClientAccessAsset } from "@/lib/client-portal/asset-access";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const asset = await prisma.asset.findUnique({
      where: { id },
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true } },
        client: { select: { id: true, name: true, company: true } },
        shoot: { select: { id: true, title: true, date: true } },
      },
    });

    if (
      !asset ||
      (session.user.role === "CLIENT" &&
        !(await canClientAccessAsset(session.user.id, asset)))
    ) {
      return NextResponse.json({ success: false, error: "Asset not found" }, { status: 404 });
    }

    const downloadUrl = await getPresignedDownloadUrl(asset.s3Key);
    return NextResponse.json({ success: true, data: { ...asset, downloadUrl } });
  } catch (error) {
    console.error("Asset get error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const role = session.user.role;
    if (!hasPermission(role, "UPDATE_ASSET")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await request.json();
    const { status, rejectedNote, isDeliverable } = body;

    const validStatuses = ["uploaded", "approved", "rejected"];
    if (status && !validStatuses.includes(status)) {
      return NextResponse.json({ success: false, error: "Invalid status" }, { status: 400 });
    }

    const updateData: any = {};
    if (status) {
      updateData.status = status;
      if (status === "approved") {
        updateData.approvedById = session.user.id;
        updateData.rejectedNote = null;
      }
      if (status === "rejected") {
        updateData.rejectedNote = rejectedNote || null;
        updateData.approvedById = null;
        updateData.isDeliverable = false;
      }
    }
    if (isDeliverable !== undefined) {
      updateData.isDeliverable = isDeliverable;
    }

    const asset = await prisma.asset.update({
      where: { id },
      data: updateData,
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true } },
        client: { select: { id: true, name: true } },
      },
    });

    const logAction = isDeliverable !== undefined
      ? (isDeliverable ? "marked_deliverable" : "removed_deliverable")
      : (status === "approved" ? "approved" : "rejected");
    const logDesc = isDeliverable !== undefined
      ? `${isDeliverable ? "Added" : "Removed"} asset "${asset.name}" ${isDeliverable ? "to" : "from"} deliverables`
      : `${status === "approved" ? "Approved" : "Rejected"} asset "${asset.name}"`;
    await createActivityLog({
      userId: session.user.id,
      action: logAction,
      entityType: "asset",
      entityId: asset.id,
      description: logDesc,
      metadata: { assetId: asset.id, status, rejectedNote, isDeliverable },
    });

    // Notify uploader via in-app notification + email
    if (status === "approved" || status === "rejected") {
      try {
        const approverName = asset.approvedBy?.name || session.user.name || "Admin";
        const isApproved = status === "approved";
        const notifTitle = isApproved ? "Asset Approved" : "Asset Needs Revision";
        const notifMessage = isApproved
          ? `${approverName} approved your asset "${asset.name}"`
          : `${approverName} rejected your asset "${asset.name}"${rejectedNote ? `: ${rejectedNote}` : ""}`;

        const notification = await prisma.notification.create({
          data: {
            userId: asset.uploadedBy.id,
            type: isApproved ? "APPROVAL_APPROVED" : "APPROVAL_REJECTED",
            title: notifTitle,
            message: notifMessage,
          },
        });
        await invalidateNotificationsCache(asset.uploadedBy.id);
        await publish(`notifications:user:${asset.uploadedBy.id}`, {
          notification: { ...notification, createdAt: notification.createdAt.toISOString() },
        });
      } catch (err) {
        console.error("Asset notification error:", err);
      }
    }

    return NextResponse.json({ success: true, data: asset });
  } catch (error) {
    console.error("Asset update error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const role = session.user.role;
    if (!hasPermission(role, "DELETE_ASSET")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const { id } = await context.params;
    const asset = await prisma.asset.findUnique({ where: { id } });
    if (!asset) {
      return NextResponse.json({ success: false, error: "Asset not found" }, { status: 404 });
    }

    // Delete from S3 first
    try {
      await deleteS3Object(asset.s3Key);
    } catch (s3Err) {
      console.error("S3 delete error (continuing):", s3Err);
    }

    await prisma.asset.delete({ where: { id } });

    await createActivityLog({
      userId: session.user.id,
      action: "deleted",
      entityType: "asset",
      entityId: id,
      description: `Deleted asset "${asset.name}"`,
    });

    return NextResponse.json({ success: true, message: "Asset deleted" });
  } catch (error) {
    console.error("Asset delete error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
