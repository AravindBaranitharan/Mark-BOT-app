import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

const scriptModel = prisma.script as any;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "MANAGE_SCRIPTS");
    if (permError) return permError;

    const { id } = await context.params;
    const body = await request.json();
    const { title, clientName, content, status, version, clientId, shootId } = body;

    const existing = await scriptModel.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Script not found" }, { status: 404 });
    }

    // The client already reviewed this script and the text has since changed:
    // clear their decision so it is sent for review again
    const contentChanged =
      typeof content === "string" && content.trim() && content.trim() !== existing.content;
    const resetApproval =
      !!existing.sharedWithClientAt && !!existing.clientApprovalStatus && !!contentChanged;

    const script = await scriptModel.update({
      where: { id },
      data: {
        ...(resetApproval && {
          clientApprovalStatus: null,
          clientApprovalNote: null,
          clientApprovedAt: null,
        }),
        ...(title?.trim() && { title: title.trim() }),
        ...(clientName?.trim() && { clientName: clientName.trim() }),
        ...(content?.trim() && { content: content.trim() }),
        ...(status && { status }),
        ...(version && { version }),
        ...(clientId !== undefined && { clientId: clientId || null }),
        ...(shootId !== undefined && { shootId: shootId || null }),
      },
      select: {
        id: true,
        title: true,
        clientName: true,
        content: true,
        status: true,
        platform: true,
        tone: true,
        language: true,
        durationSec: true,
        team: true,
        version: true,
        clientId: true,
        shootId: true,
        sharedWithClientAt: true,
        clientApprovalStatus: true,
        clientApprovalNote: true,
        clientApprovedAt: true,
        client: { select: { id: true, name: true, company: true } },
        shoot: {
          select: {
            id: true,
            title: true,
            date: true,
            status: true,
            location: true,
            shootType: true,
            duration: true,
            timeSlot: true,
          },
        },
        createdAt: true,
        updatedAt: true,
        createdBy: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ success: true, data: script });
  } catch (error) {
    console.error("Script PATCH error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "MANAGE_SCRIPTS");
    if (permError) return permError;

    const { id } = await context.params;
    const existing = await scriptModel.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Script not found" }, { status: 404 });
    }

    await scriptModel.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Script DELETE error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
