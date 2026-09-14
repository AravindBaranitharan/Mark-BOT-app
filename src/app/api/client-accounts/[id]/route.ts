import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { requirePermission } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const clientAccount = await prisma.clientAccount.findUnique({
      where: { id },
      include: {
        client: true,
      },
    });

    if (!clientAccount) {
      return NextResponse.json(
        { success: false, error: "Client account not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: clientAccount.id,
        email: clientAccount.email,
        clientName: clientAccount.client.name,
        clientId: clientAccount.clientId,
      },
    });
  } catch (error) {
    logger.error("Get client account error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to get client account" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const permError = requirePermission(session.user.role, "MANAGE_CLIENT_ACCOUNT");
    if (permError) return permError;

    const body = await request.json();
    const { action, password } = body;

    const clientAccount = await prisma.clientAccount.findUnique({
      where: { id },
    });

    if (!clientAccount) {
      return NextResponse.json(
        { success: false, error: "Client account not found" },
        { status: 404 }
      );
    }

    if (action === "reset_password") {
      if (!password) {
        return NextResponse.json(
          { success: false, error: "Password is required" },
          { status: 400 }
        );
      }

      const hashedPassword = await bcrypt.hash(password, 12);

      await prisma.clientAccount.update({
        where: { id },
        data: { password: hashedPassword },
      });

      return NextResponse.json({
        success: true,
        message: "Password reset successfully",
      });
    }

    return NextResponse.json(
      { success: false, error: "Invalid action" },
      { status: 400 }
    );
  } catch (error) {
    logger.error("Update client account error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update client account" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const permError = requirePermission(session.user.role, "MANAGE_CLIENT_ACCOUNT");
    if (permError) return permError;

    const clientAccount = await prisma.clientAccount.findUnique({
      where: { id },
    });

    if (!clientAccount) {
      return NextResponse.json(
        { success: false, error: "Client account not found" },
        { status: 404 }
      );
    }

    await prisma.clientAccount.delete({
      where: { id },
    });

    return NextResponse.json({
      success: true,
      message: "Client account deleted successfully",
    });
  } catch (error) {
    logger.error("Delete client account error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to delete client account" },
      { status: 500 }
    );
  }
}
