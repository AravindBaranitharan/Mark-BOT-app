import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { getTenantContext } from "@/lib/auth/tenant";
import { getWorkFunctions } from "@/lib/work-roles/server";
import { isManagementRole } from "@/lib/work-roles/resolve";

// GET: the signed-in user's work functions (derived from their team titles), used to show
// the right queues. Read-only; it changes no access.
export async function GET() {
  try {
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");
    const functions = ctx.isSuperAdmin ? [] : [...(await getWorkFunctions(ctx.userId))];
    return NextResponse.json({
      success: true,
      data: { functions, isManagement: isManagementRole(ctx.role) },
    });
  } catch (error) {
    logger.error("Get work roles error:", error);
    return apiError(500, "Internal server error");
  }
}
