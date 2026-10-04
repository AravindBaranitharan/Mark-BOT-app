import { NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { getTenantContext } from "@/lib/auth/tenant";
import { apiError } from "@/lib/api-error";
import {
  canAccessClientBoard,
  canUseBoard,
  isBoardLead,
} from "@/lib/board/access";

export interface BoardCaller {
  userId: string;
  role: UserRole;
  isLead: boolean;
}

/**
 * Authenticate the caller and check they may open this client's board.
 * Returns the caller, or a ready-to-return error response.
 */
export async function requireBoardAccess(
  clientId: string,
): Promise<{ caller: BoardCaller } | { error: NextResponse }> {
  const ctx = await getTenantContext();
  if (!ctx) return { error: apiError(401, "Unauthorized") };

  // SUPER_ADMIN never works inside a tenant's data
  if (ctx.isSuperAdmin || !canUseBoard(ctx.role)) {
    return { error: apiError(403, "Insufficient permissions") };
  }

  const allowed = await canAccessClientBoard(ctx.userId, ctx.role, clientId);
  if (!allowed) {
    // Same answer for "missing" and "not yours" so ids can't be probed
    return { error: apiError(404, "Client board not found") };
  }

  return {
    caller: {
      userId: ctx.userId,
      role: ctx.role,
      isLead: isBoardLead(ctx.role),
    },
  };
}

/** Like requireBoardAccess, but also demands Team Lead or higher. */
export async function requireBoardLead(
  clientId: string,
): Promise<{ caller: BoardCaller } | { error: NextResponse }> {
  const result = await requireBoardAccess(clientId);
  if ("error" in result) return result;
  if (!result.caller.isLead) {
    return {
      error: apiError(403, "Only Team Leads and above can do this"),
    };
  }
  return result;
}
