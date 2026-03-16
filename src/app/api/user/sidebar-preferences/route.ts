import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { publish } from "@/lib/pubsub";
import {
  getCachedSidebarPreferences,
  setCachedSidebarPreferences,
  invalidateSidebarPreferencesCache,
} from "@/lib/cache/sidebar-preferences";

const sidebarPreferencesSchema = z.object({
  itemOrder: z.record(z.string(), z.array(z.string())),
  hiddenItems: z.array(z.string()),
});

const DEFAULT_ORDER = {
  Production: ["dashboard", "assets", "scripts", "calendar"],
  Management: ["clients", "staff", "billing", "reports", "logs"],
  Teams: ["teams"],
};

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Find user by ID or email (for mock users)
    let user = await prisma.user.findUnique({
      where: { id: session.user.id },
    });

    if (!user && session.user.email) {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
      });
    }

    if (!user) {
      return NextResponse.json(
        {
          success: true,
          data: {
            itemOrder: DEFAULT_ORDER,
            hiddenItems: [],
          },
        },
        { status: 200 }
      );
    }

    const cached = await getCachedSidebarPreferences(user.id);
    if (cached != null) {
      return NextResponse.json({ success: true, data: cached });
    }

    const preferences = await prisma.userSidebarPreference.findUnique({
      where: { userId: user.id },
    });

    if (!preferences) {
      const defaultData = {
        itemOrder: DEFAULT_ORDER,
        hiddenItems: [] as string[],
      };
      await setCachedSidebarPreferences(user.id, defaultData);
      return NextResponse.json(
        { success: true, data: defaultData },
        { status: 200 }
      );
    }

    const data = {
      itemOrder: preferences.itemOrder as Record<string, string[]>,
      hiddenItems: preferences.hiddenItems,
    };
    await setCachedSidebarPreferences(user.id, data);

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    logger.error("Sidebar preferences fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const validatedData = sidebarPreferencesSchema.parse(body);

    // Find user by ID or email (for mock users)
    let user = await prisma.user.findUnique({
      where: { id: session.user.id },
    });

    if (!user && session.user.email) {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
      });
    }

    if (!user) {
      return NextResponse.json(
        { success: false, error: "User not found. Please run the seed script or create a user account." },
        { status: 404 }
      );
    }

    const preferences = await prisma.userSidebarPreference.upsert({
      where: { userId: user.id },
      update: {
        itemOrder: validatedData.itemOrder,
        hiddenItems: validatedData.hiddenItems,
      },
      create: {
        userId: user.id,
        itemOrder: validatedData.itemOrder,
        hiddenItems: validatedData.hiddenItems,
      },
    });

    const data = {
      itemOrder: preferences.itemOrder as Record<string, string[]>,
      hiddenItems: preferences.hiddenItems,
    };
    await invalidateSidebarPreferencesCache(user.id);
    await setCachedSidebarPreferences(user.id, data);
    try {
      await publish(`user:${user.id}:sidebar`, { type: "updated", data });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data,
      message: "Sidebar preferences updated successfully",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: "Invalid request data", issues: error.issues },
        { status: 400 }
      );
    }

    logger.error("Sidebar preferences update error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Find user by ID or email (for mock users)
    let user = await prisma.user.findUnique({
      where: { id: session.user.id },
    });

    if (!user && session.user.email) {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
      });
    }

    if (!user) {
      return NextResponse.json(
        { success: false, error: "User not found" },
        { status: 404 }
      );
    }

    await prisma.userSidebarPreference.delete({
      where: { userId: user.id },
    }).catch(() => {
      // Ignore if preferences don't exist
    });

    await invalidateSidebarPreferencesCache(user.id);
    try {
      await publish(`user:${user.id}:sidebar`, {
        type: "reset",
        data: { itemOrder: DEFAULT_ORDER, hiddenItems: [] },
      });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      message: "Sidebar preferences reset to default",
    });
  } catch (error) {
    logger.error("Sidebar preferences delete error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

