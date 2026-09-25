import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import bcrypt from "bcryptjs";
import { syncClientUser } from "@/lib/auth/client-user";

function generateTempPassword(): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
  let password = "";
  for (let i = 0; i < 12; i++) {
    password += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return password;
}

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

    // Only Directors and Project Managers can create client accounts
    if (!hasPermission(userRole, "MANAGE_CLIENT_ACCOUNT")) {
      return NextResponse.json(
        {
          success: false,
          error: "Only directors and PMs can create client accounts",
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

    // Check if client already has an account
    const existingAccount = await prisma.clientAccount.findFirst({
      where: { clientId },
    });

    if (existingAccount) {
      return NextResponse.json(
        { success: false, error: "Client already has an account" },
        { status: 400 }
      );
    }

    // Generate temporary password
    const tempPassword = generateTempPassword();
    const hashedPassword = await bcrypt.hash(tempPassword, 12);

    // Create client account using client's email
    const clientAccount = await prisma.clientAccount.create({
      data: {
        email: client.email,
        password: hashedPassword,
        clientId: clientId,
      },
      include: {
        client: true,
      },
    });

    await syncClientUser(clientAccount.id);

    return NextResponse.json({
      success: true,
      data: {
        email: clientAccount.email,
        tempPassword: tempPassword,
        clientName: client.name,
      },
      message: "Client account created successfully",
    });
  } catch (error) {
    logger.error("Client account creation error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
