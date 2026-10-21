import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { hasPermission } from "@/lib/rbac/guard";
import { canAccessClientData } from "@/lib/board/access";
import { listReelEditorCandidates } from "@/lib/reel-editor/server";

type RouteContext = { params: Promise<{ id: string }> };

// GET - staff who can be picked as the video editor of this client's reels: people on the
// client's team plus anyone with a video editor / editing head role. Same audience as the
// people allowed to edit reels. Returns names only (no emails).
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(session.user.role, "UPDATE_REEL")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }
    if (!(await canAccessClientData(session.user.id, session.user.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const data = await listReelEditorCandidates(clientId);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    logger.error("Get reel editors error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
