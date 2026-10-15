import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import { createActivityLog } from "@/lib/utils/activity-logger";
import {
  canAccessLead,
  canUseLeads,
  leadStageLabel,
  updateLeadSchema,
} from "@/lib/leads/constants";
import {
  getLeadCaller,
  isActiveSalesUser,
  notifyLeadWon,
  serializeLead,
  userNames,
} from "@/lib/leads/server";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// GET: one lead (404 when it does not exist or the caller may not see it)
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");

    const caller = await getLeadCaller(ctx);
    if (!canUseLeads(caller)) return apiError(403, "Insufficient permissions");

    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead || !canAccessLead(caller, lead)) return apiError(404, "Lead not found");

    const [names, client] = await Promise.all([
      userNames([lead.ownerId, lead.createdById]),
      lead.convertedClientId
        ? prisma.client.findUnique({
            where: { id: lead.convertedClientId },
            select: { id: true, name: true },
          })
        : null,
    ]);

    return NextResponse.json({
      success: true,
      data: { ...serializeLead(lead, names), convertedClient: client },
    });
  } catch (error) {
    logger.error("Get lead error:", error);
    return apiError(500, "Internal server error");
  }
}

// PATCH: edit a lead, move its stage, or (Directors / PMs only) reassign its owner.
// Moving into "won" notifies the Project Managers once.
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");

    const caller = await getLeadCaller(ctx);
    if (!canUseLeads(caller)) return apiError(403, "Insufficient permissions");

    const existing = await prisma.lead.findUnique({ where: { id } });
    if (!existing || !canAccessLead(caller, existing)) return apiError(404, "Lead not found");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiError(400, "Invalid JSON body");
    }
    const parsed = updateLeadSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(400, "Invalid input data", {
        details: parsed.error.issues.map((i) => i.message).join("; "),
      });
    }
    const input = parsed.data;

    const data: Prisma.LeadUpdateManyMutationInput & { ownerId?: string } = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.contactName !== undefined) data.contactName = input.contactName;
    if (input.email !== undefined) data.email = input.email;
    if (input.phone !== undefined) data.phone = input.phone;
    if (input.source !== undefined) data.source = input.source;
    if (input.notes !== undefined) data.notes = input.notes;

    if (input.ownerId !== undefined && input.ownerId !== existing.ownerId) {
      if (!caller.isManagement) {
        return apiError(403, "Only directors and PMs can reassign a lead");
      }
      if (!input.ownerId) return apiError(400, "A lead needs an owner");
      if (!(await isActiveSalesUser(input.ownerId))) {
        return apiError(400, "The owner must be an active member of the sales team");
      }
      data.ownerId = input.ownerId;
    }

    const movingToWon = input.stage === "won" && existing.stage !== "won";
    if (input.stage !== undefined && input.stage !== existing.stage) {
      if (existing.convertedClientId) {
        return apiError(409, "This lead has already been converted to a client");
      }
      data.stage = input.stage;
      data.wonAt = input.stage === "won" ? new Date() : null;
      if (input.stage !== "lost" && input.lostReason === undefined) data.lostReason = null;
    }
    if (input.lostReason !== undefined) {
      data.lostReason = (input.stage ?? existing.stage) === "lost" ? input.lostReason : null;
    }

    // Claim the move into "won" with a conditional update so two requests at the same moment
    // can't both notify the PMs.
    const claim = await prisma.lead.updateMany({
      where: movingToWon ? { id, stage: { not: "won" } } : { id },
      data,
    });
    if (claim.count === 0) {
      // Nothing was saved, including any other fields sent with the move to Won
      return movingToWon
        ? apiError(409, "This lead was just moved to Won. Reload and try again.")
        : apiError(404, "Lead not found");
    }

    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead) return apiError(404, "Lead not found");

    if (movingToWon) {
      await notifyLeadWon({ id: lead.id, name: lead.name });
    }

    const stageChanged = input.stage !== undefined && input.stage !== existing.stage;
    const ownerChanged = data.ownerId !== undefined;
    await createActivityLog({
      userId: ctx.userId,
      action: "updated",
      entityType: "lead",
      entityId: id,
      description: stageChanged
        ? `Moved lead "${lead.name}" from ${leadStageLabel(existing.stage)} to ${leadStageLabel(lead.stage)}`
        : ownerChanged
          ? `Reassigned lead "${lead.name}"`
          : `Updated lead "${lead.name}"`,
      metadata: {
        leadId: id,
        changedFields: Object.keys(data),
        ...(stageChanged ? { fromStage: existing.stage, toStage: lead.stage } : {}),
        ...(ownerChanged ? { fromOwnerId: existing.ownerId, toOwnerId: lead.ownerId } : {}),
      },
    });

    const names = await userNames([lead.ownerId, lead.createdById]);
    return NextResponse.json({ success: true, data: serializeLead(lead, names) });
  } catch (error) {
    logger.error("Update lead error:", error);
    return apiError(500, "Internal server error");
  }
}

// DELETE: Directors and Project Managers only
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");

    const caller = await getLeadCaller(ctx);
    if (!caller.isManagement) return apiError(403, "Only directors and PMs can delete leads");

    const existing = await prisma.lead.findUnique({ where: { id } });
    if (!existing) return apiError(404, "Lead not found");

    await prisma.lead.delete({ where: { id } });

    await createActivityLog({
      userId: ctx.userId,
      action: "deleted",
      entityType: "lead",
      entityId: id,
      description: `Deleted lead "${existing.name}"`,
      metadata: { leadId: id, stage: existing.stage, convertedClientId: existing.convertedClientId },
    });

    return NextResponse.json({ success: true, message: "Lead deleted" });
  } catch (error) {
    logger.error("Delete lead error:", error);
    return apiError(500, "Internal server error");
  }
}
