import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { LEAD_STAGES, canUseLeads, createLeadSchema, isLeadStage } from "@/lib/leads/constants";
import {
  getLeadCaller,
  isActiveSalesUser,
  leadAccessWhere,
  serializeLead,
  userNames,
} from "@/lib/leads/server";

export const dynamic = "force-dynamic";

// GET: leads the caller may see (all for Directors / PMs, own for sales), newest first.
// Query: stage, ownerId, search, limit, offset. `stageCounts` ignores the stage filter so the
// page can show a count per stage.
export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");

    const caller = await getLeadCaller(ctx);
    if (!canUseLeads(caller)) return apiError(403, "Insufficient permissions");

    const { searchParams } = new URL(request.url);
    const stage = searchParams.get("stage");
    const ownerId = searchParams.get("ownerId");
    const search = searchParams.get("search")?.trim();
    const limit = Math.min(parseInt(searchParams.get("limit") || "100", 10) || 100, 200);
    const offset = Math.max(parseInt(searchParams.get("offset") || "0", 10) || 0, 0);

    if (stage && !isLeadStage(stage)) return apiError(400, "Invalid stage");

    const base: Prisma.LeadWhereInput[] = [leadAccessWhere(caller)];
    if (ownerId) base.push({ ownerId });
    if (search) {
      base.push({
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { contactName: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { phone: { contains: search, mode: "insensitive" } },
        ],
      });
    }
    const baseWhere: Prisma.LeadWhereInput = { AND: base };
    const where: Prisma.LeadWhereInput = stage ? { AND: [baseWhere, { stage }] } : baseWhere;

    const [leads, total, grouped] = await Promise.all([
      prisma.lead.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        take: limit,
        skip: offset,
      }),
      prisma.lead.count({ where }),
      prisma.lead.groupBy({ by: ["stage"], where: baseWhere, _count: { _all: true } }),
    ]);

    const names = await userNames(leads.flatMap((l) => [l.ownerId, l.createdById]));
    const stageCounts: Record<string, number> = Object.fromEntries(LEAD_STAGES.map((s) => [s, 0]));
    for (const g of grouped) stageCounts[g.stage] = (stageCounts[g.stage] ?? 0) + g._count._all;

    return NextResponse.json({
      success: true,
      data: leads.map((l) => serializeLead(l, names)),
      pagination: { total, limit, offset, hasMore: offset + limit < total },
      stageCounts,
    });
  } catch (error) {
    logger.error("Leads fetch error:", error);
    return apiError(500, "Internal server error");
  }
}

// POST: create a lead. The owner is the caller unless a Director / PM names a sales person.
export async function POST(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");

    const caller = await getLeadCaller(ctx);
    if (!canUseLeads(caller)) return apiError(403, "Insufficient permissions");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiError(400, "Invalid JSON body");
    }

    const parsed = createLeadSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(400, "Invalid input data", {
        details: parsed.error.issues.map((i) => i.message).join("; "),
      });
    }
    const input = parsed.data;

    let ownerId = ctx.userId;
    if (input.ownerId && input.ownerId !== ctx.userId) {
      if (!caller.isManagement) {
        return apiError(403, "Only directors and PMs can assign a lead to someone else");
      }
      if (!(await isActiveSalesUser(input.ownerId))) {
        return apiError(400, "The owner must be an active member of the sales team");
      }
      ownerId = input.ownerId;
    }

    const lead = await prisma.lead.create({
      data: {
        name: input.name,
        contactName: input.contactName ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
        source: input.source ?? null,
        notes: input.notes ?? null,
        stage: "new",
        ownerId,
        createdById: ctx.userId,
      },
    });

    await createActivityLog({
      userId: ctx.userId,
      action: "created",
      entityType: "lead",
      entityId: lead.id,
      description: `Added lead "${lead.name}"`,
      metadata: { leadId: lead.id, ownerId },
    });

    const names = await userNames([lead.ownerId, lead.createdById]);
    return NextResponse.json(
      { success: true, data: serializeLead(lead, names), message: "Lead created" },
      { status: 201 },
    );
  } catch (error) {
    logger.error("Lead creation error:", error);
    return apiError(500, "Internal server error");
  }
}
