import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json();
    const { title, clientName, content, status, version } = body;

    const existing = await prisma.script.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Script not found" }, { status: 404 });
    }

    const script = await prisma.script.update({
      where: { id },
      data: {
        ...(title?.trim() && { title: title.trim() }),
        ...(clientName?.trim() && { clientName: clientName.trim() }),
        ...(content?.trim() && { content: content.trim() }),
        ...(status && { status }),
        ...(version && { version }),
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

    const { id } = await context.params;
    const existing = await prisma.script.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Script not found" }, { status: 404 });
    }

    await prisma.script.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Script DELETE error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
