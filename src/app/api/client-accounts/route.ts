import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { syncClientUser } from "@/lib/auth/client-user";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { requirePermission } from "@/lib/rbac/guard";
import {
  getCachedClientAccounts,
  setCachedClientAccounts,
  invalidateClientAccountsCache,
} from "@/lib/cache/client-accounts";

export async function GET() {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const cached = await getCachedClientAccounts();
    if (cached != null) {
      return NextResponse.json({ success: true, data: cached, cached: true });
    }

    const clientAccounts = await prisma.clientAccount.findMany({
      include: {
        client: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    await setCachedClientAccounts(clientAccounts);

    return NextResponse.json({
      success: true,
      data: clientAccounts,
    });
  } catch (error) {
    logger.error("Get client accounts error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to get client accounts" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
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
    const { clientId, email, password } = body;

    // Validate required fields
    if (!clientId || !email || !password) {
      return NextResponse.json(
        {
          success: false,
          error: "Client ID, email, and password are required",
        },
        { status: 400 }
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

    // Check if account already exists
    const existingAccount = await prisma.clientAccount.findUnique({
      where: { email },
    });

    if (existingAccount) {
      return NextResponse.json(
        { success: false, error: "Account with this email already exists" },
        { status: 400 }
      );
    }

    // Generate a temporary password if none provided
    const tempPassword = password || Math.random().toString(36).slice(-8);

    // Hash password
    const hashedPassword = await bcrypt.hash(tempPassword, 12);

    // Create client account
    const clientAccount = await prisma.clientAccount.create({
      data: {
        email,
        password: hashedPassword,
        clientId,
      },
      include: {
        client: true,
      },
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "client_account",
      entityId: clientAccount.id,
      description: `Created account for client "${clientAccount.client.name}" (${email})`,
      metadata: {
        accountId: clientAccount.id,
        clientId,
        clientName: clientAccount.client.name,
        email,
      },
      newValues: {
        email,
        clientId,
      },
      teamId: clientAccount.client.teamId || undefined,
    });

    await syncClientUser(clientAccount.id);
    await invalidateClientAccountsCache();

    return NextResponse.json({
      success: true,
      data: {
        id: clientAccount.id,
        email: clientAccount.email,
        clientName: clientAccount.client.name,
        tempPassword: tempPassword, // Return the temporary password
      },
      message: "Client account created successfully",
    });
  } catch (error) {
    logger.error("Client account creation error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to create client account",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
