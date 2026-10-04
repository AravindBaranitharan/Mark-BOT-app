import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { getTenantContext } from "@/lib/auth/tenant";
import {
  canUseBoard,
  listBoardClients,
  listMyTeams,
} from "@/lib/board/access";
import type { BoardClientsDTO } from "@/lib/board/types";

// GET: clients whose boards the caller can open, plus the caller's own teams
// (feeds the client switcher)
export async function GET() {
  try {
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");
    if (ctx.isSuperAdmin || !canUseBoard(ctx.role)) {
      return apiError(403, "Insufficient permissions");
    }

    const [clients, myTeams] = await Promise.all([
      listBoardClients(ctx.userId, ctx.role),
      listMyTeams(ctx.userId, ctx.role),
    ]);
    const data: BoardClientsDTO = { clients, myTeams };
    return NextResponse.json({ success: true, data });
  } catch (error) {
    logger.error("Board clients fetch error:", error);
    return apiError(500, "Internal server error");
  }
}
