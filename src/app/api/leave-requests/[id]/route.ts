import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole, LeaveRequestStatus } from "@prisma/client";
import { invalidateLeaveRequestsCache } from "@/lib/cache/leave-requests";
import { publish } from "@/lib/pubsub";

type RouteContext = {
  params: Promise<{ id: string }>;
};

// DELETE /api/leave-requests/[id] - Cancel leave request (only if pending)
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userId = session.user.id;
    const { id } = await context.params;

    const leaveRequest = await prisma.leaveRequest.findUnique({
      where: { id },
    });

    if (!leaveRequest) {
      return NextResponse.json(
        { success: false, error: "Leave request not found" },
        { status: 404 },
      );
    }

    // Only the user who created it can cancel, and only if pending
    if (leaveRequest.userId !== userId) {
      return NextResponse.json(
        {
          success: false,
          error: "You can only cancel your own leave requests",
        },
        { status: 403 },
      );
    }

    if (leaveRequest.status !== "PENDING") {
      return NextResponse.json(
        {
          success: false,
          error: "Only pending leave requests can be cancelled",
        },
        { status: 400 },
      );
    }

    await prisma.leaveRequest.update({
      where: { id },
      data: {
        status: "CANCELLED",
      },
    });

    await invalidateLeaveRequestsCache(leaveRequest.userId);

    try {
      await publish(`leave-requests:user:${leaveRequest.userId}`, {
        leaveRequest: { ...leaveRequest, status: "CANCELLED" },
        action: "cancelled",
      });
      await publish("leave-requests:updated", {
        leaveRequest: { ...leaveRequest, status: "CANCELLED" },
        action: "cancelled",
      });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      message: "Leave request cancelled successfully",
    });
  } catch (error) {
    logger.error("Leave request cancel error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
