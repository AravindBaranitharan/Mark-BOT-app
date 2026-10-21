import { NextRequest, NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { onTeamWhere } from "@/lib/clients/team-scope";
import { getTenantContext } from "@/lib/auth/tenant";
import { MONTH_REGEX } from "@/lib/client-topics/constants";
import { isManagementRole } from "@/lib/work-roles/resolve";
import { attributeDelays, itemsHeldBy, itemsVisibleTo, summarizeItems } from "@/lib/pipeline/delays";
import { getPipelineDelays } from "@/lib/pipeline/server";
import type { PipelineDelaysResponse } from "@/lib/pipeline/types";

export const dynamic = "force-dynamic";

const STAFF_ROLES: UserRole[] = [
  UserRole.DIRECTOR,
  UserRole.PROJECT_MANAGER,
  UserRole.TEAM_MANAGER,
  UserRole.TEAM_MEMBER,
];

// GET /api/pipeline/delays?clientId=&month=YYYY-MM&mine=1
// Everything in the content pipeline that is waiting on someone, how late it is, and the
// waiting days per owner and stage for the month (default: this month).
//  - Directors and Project Managers see every client,
//  - Team Managers see the clients of the teams they manage plus whatever they hold,
//  - everyone else sees only the items they hold.
// `mine=1` narrows any of these to just the items the caller holds (used by My Work).
export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");
    if (ctx.isSuperAdmin || !ctx.organizationId || !STAFF_ROLES.includes(ctx.role)) {
      return apiError(403, "Insufficient permissions");
    }

    const params = new URL(request.url).searchParams;
    const clientId = params.get("clientId")?.trim() || undefined;
    const month = params.get("month")?.trim() || undefined;
    const mine = params.get("mine") === "1";
    if (month && !MONTH_REGEX.test(month)) return apiError(400, "Month must be YYYY-MM");

    const now = new Date();
    const { items: all, data } = await getPipelineDelays({
      organizationId: ctx.organizationId,
      clientId,
      month,
      now,
    });

    const seesAll = isManagementRole(ctx.role) && !mine;
    let managedClientIds: string[] = [];
    if (!mine && !seesAll && ctx.role === UserRole.TEAM_MANAGER) {
      const clients = await prisma.client.findMany({
        where: onTeamWhere({ userId: ctx.userId, role: "manager" }),
        select: { id: true },
      });
      managedClientIds = clients.map((c) => c.id);
    }

    const items = mine
      ? itemsHeldBy(all, ctx.userId)
      : seesAll
        ? all
        : itemsVisibleTo(all, { userId: ctx.userId, seesAll, managedClientIds });

    const body: PipelineDelaysResponse = {
      success: true,
      data: {
        ...data,
        items,
        // Recomputed so a restricted viewer's totals only cover what they can see
        summary: summarizeItems(items),
        attribution: seesAll ? data.attribution : attributeDelays(items, data.month, now),
      },
    };
    return NextResponse.json(body);
  } catch (error) {
    logger.error("Get pipeline delays error:", error);
    return apiError(500, "Internal server error");
  }
}
