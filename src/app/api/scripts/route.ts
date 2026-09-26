import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

const scriptModel = prisma.script as any;

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const scripts = await scriptModel.findMany({
      orderBy: { createdAt: "desc" },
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

    return NextResponse.json({ success: true, data: scripts });
  } catch (error) {
    console.error("Scripts GET error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "MANAGE_SCRIPTS");
    if (permError) return permError;

    const body = await request.json();
    const {
      title,
      clientName,
      content,
      status,
      platform,
      tone,
      language,
      durationSec,
      team,
      version,
      clientId,
      shootId,
    } = body;

    if (!title?.trim() || !clientName?.trim() || !content?.trim()) {
      return NextResponse.json(
        { success: false, error: "Title, clientName, and content are required" },
        { status: 400 },
      );
    }

    const script = await scriptModel.create({
      data: {
        title: title.trim(),
        clientName: clientName.trim(),
        content: content.trim(),
        status: status || "Draft",
        platform: platform || null,
        tone: tone || null,
        language: language || null,
        durationSec: durationSec ? Number(durationSec) : null,
        team: team || "AI Studio",
        version: version || "v1.0",
        clientId: clientId || null,
        shootId: shootId || null,
        createdById: session.user.id,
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
    console.error("Scripts POST error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
