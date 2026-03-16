import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// GET: Fetch all stashed reels for a client
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Fetch all stashed reels for this client
    // Limit to reasonable number to prevent large payloads
    const stashedReels = await prisma.reel.findMany({
      where: {
        clientId,
        videoStatus: {
          equals: "stashed",
          mode: "insensitive",
        },
      },
      include: {
        shoot: {
          select: {
            id: true,
            title: true,
            date: true,
          },
        },
      },
      orderBy: [
        { completedDate: "desc" },
        { deliveredDate: "desc" },
        { createdAt: "desc" },
      ],
      take: 1000, // Limit to prevent excessive data transfer
    });

    return NextResponse.json({
      success: true,
      data: stashedReels,
    });
  } catch (error) {
    logger.error("Error fetching stashed reels:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch stashed reels" },
      { status: 500 }
    );
  }
}
