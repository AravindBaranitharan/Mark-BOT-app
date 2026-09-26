import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { notifyClient } from "@/lib/notifications/notify";

export const dynamic = "force-dynamic";

// POST { share: boolean } - explicitly send a script to (or recall it from) the client portal
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(session.user.role, "MANAGE_SCRIPTS")) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body.share !== "boolean") {
      return NextResponse.json(
        { success: false, error: "share (boolean) is required" },
        { status: 400 },
      );
    }
    const share: boolean = body.share;

    const existing = await prisma.script.findUnique({
      where: { id },
      select: { id: true, title: true, clientId: true, clientApprovalStatus: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Script not found" }, { status: 404 });
    }
    if (!existing.clientId) {
      return NextResponse.json(
        { success: false, error: "Script is not linked to a client" },
        { status: 400 },
      );
    }

    const data = share
      ? {
          sharedWithClientAt: new Date(),
          // A re-share after requested changes starts a fresh approval round
          ...(existing.clientApprovalStatus === "changes_requested"
            ? { clientApprovalStatus: null, clientApprovalNote: null, clientApprovedAt: null }
            : {}),
        }
      : { sharedWithClientAt: null };

    const script = await prisma.script.update({
      where: { id },
      data,
      select: {
        id: true,
        sharedWithClientAt: true,
        clientApprovalStatus: true,
        clientApprovalNote: true,
        clientApprovedAt: true,
      },
    });

    if (share) {
      try {
        await notifyClient(existing.clientId, {
          type: "APPROVAL_REQUESTED",
          title: "Script ready for your approval",
          message: `Script "${existing.title}" is ready for your review`,
          link: "/client-portal/approvals",
        });
      } catch (notifyError) {
        console.error("[script share notify]", notifyError);
      }
    }

    return NextResponse.json({ success: true, data: script });
  } catch (error) {
    console.error("Script share error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
