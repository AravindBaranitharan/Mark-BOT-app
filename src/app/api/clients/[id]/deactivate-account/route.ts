import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;

    // Only Directors and Project Managers can deactivate client accounts
    if (!hasPermission(userRole, "MANAGE_CLIENT_ACCOUNT")) {
      return NextResponse.json(
        {
          success: false,
          error: "Only directors and PMs can deactivate client accounts",
        },
        { status: 403 }
      );
    }

    // Check if client exists
    const client = await prisma.client.findUnique({
      where: { id: clientId },
    });

    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 }
      );
    }

    // Check if client has an account
    const clientAccount = await prisma.clientAccount.findFirst({
      where: { clientId },
    });

    if (!clientAccount) {
      return NextResponse.json(
        { success: false, error: "Client does not have an account" },
        { status: 400 }
      );
    }

    // Block portal login for the linked user, then delete the account
    if (clientAccount.userId) {
      await prisma.user.update({
        where: { id: clientAccount.userId },
        data: { isActive: false },
      });
    }
    await prisma.clientAccount.delete({
      where: { id: clientAccount.id },
    });

    return NextResponse.json({
      success: true,
      message: "Client account deactivated successfully",
    });
  } catch (error) {
    logger.error("Account deactivation error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
