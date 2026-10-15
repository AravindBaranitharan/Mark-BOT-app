import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import { createActivityLog } from "@/lib/utils/activity-logger";
import {
  buildCaseSheetSchema,
  normalizeStoredData,
  CASE_SHEET_FIELDS,
  type CaseSheetData,
} from "@/lib/case-sheet/fields";
import { canAccessLead, canUseLeads } from "@/lib/leads/constants";
import { getLeadCaller } from "@/lib/leads/server";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

const caseSheetSchema = buildCaseSheetSchema();

/**
 * The case sheet has one home: `Lead.caseSheet` until the lead becomes a client, then the
 * client's own `ClientCaseSheet` (the conversion copies the answers across). Access is still
 * decided by the lead, so the sales person who closed the deal can keep filling it in even
 * though they cannot open the client page.
 */

// GET: the lead's sales case sheet (null when none has been filled in yet)
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");

    const caller = await getLeadCaller(ctx);
    if (!canUseLeads(caller)) return apiError(403, "Insufficient permissions");

    const lead = await prisma.lead.findUnique({
      where: { id },
      select: {
        id: true,
        ownerId: true,
        createdById: true,
        caseSheet: true,
        convertedClientId: true,
      },
    });
    if (!lead || !canAccessLead(caller, lead)) return apiError(404, "Lead not found");

    if (lead.convertedClientId) {
      const sheet = await prisma.clientCaseSheet.findUnique({
        where: { clientId: lead.convertedClientId },
        select: { data: true },
      });
      return NextResponse.json({
        success: true,
        data: sheet ? { data: normalizeStoredData(sheet.data) } : null,
      });
    }

    return NextResponse.json({
      success: true,
      data: lead.caseSheet ? { data: normalizeStoredData(lead.caseSheet) } : null,
    });
  } catch (error) {
    logger.error("Get lead case sheet error:", error);
    return apiError(500, "Failed to fetch case sheet");
  }
}

// PUT: replace the case sheet with the submitted answers
export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");

    const caller = await getLeadCaller(ctx);
    if (!canUseLeads(caller)) return apiError(403, "Insufficient permissions");

    const lead = await prisma.lead.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        ownerId: true,
        createdById: true,
        caseSheet: true,
        convertedClientId: true,
      },
    });
    if (!lead || !canAccessLead(caller, lead)) return apiError(404, "Lead not found");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiError(400, "Invalid JSON body");
    }

    // Accept either the bare answers object or { data: {...} }.
    const payload =
      body && typeof body === "object" && !Array.isArray(body) && "data" in body
        ? (body as { data: unknown }).data
        : body;

    const parsed = caseSheetSchema.safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }
    const data: CaseSheetData = parsed.data;

    let existed: boolean;
    let before: CaseSheetData;
    let logEntity: { entityType: string; entityId: string; label: string };

    if (lead.convertedClientId) {
      const clientId = lead.convertedClientId;
      const client = await prisma.client.findUnique({
        where: { id: clientId },
        select: { id: true, name: true, organizationId: true },
      });
      if (!client) return apiError(404, "Client not found");

      const existing = await prisma.clientCaseSheet.findUnique({
        where: { clientId },
        select: { data: true },
      });
      existed = !!existing;
      before = normalizeStoredData(existing?.data);

      await prisma.clientCaseSheet.upsert({
        where: { clientId },
        create: {
          clientId,
          data: data as Prisma.InputJsonObject,
          updatedById: ctx.userId,
          organizationId: client.organizationId,
        },
        update: {
          data: data as Prisma.InputJsonObject,
          updatedById: ctx.userId,
        },
        select: { id: true },
      });
      logEntity = { entityType: "client", entityId: clientId, label: `client "${client.name}"` };
    } else {
      existed = !!lead.caseSheet;
      before = normalizeStoredData(lead.caseSheet);
      // Conditional on not being converted yet: a conversion that landed after we read the
      // lead has already copied the sheet to the client, so this write would be lost
      const saved = await prisma.lead.updateMany({
        where: { id, convertedClientId: null },
        data: { caseSheet: data as Prisma.InputJsonObject },
      });
      if (saved.count === 0) {
        return apiError(409, "This lead was just converted to a client. Reload to edit its case sheet.");
      }
      logEntity = { entityType: "lead", entityId: id, label: `lead "${lead.name}"` };
    }

    // Log which questions changed, not the answers themselves (they hold
    // prospect contact details and pricing).
    const changedFields = CASE_SHEET_FIELDS.filter((f) => before[f.key] !== data[f.key]).map(
      (f) => f.key,
    );
    await createActivityLog({
      userId: ctx.userId,
      action: existed ? "updated" : "created",
      entityType: logEntity.entityType,
      entityId: logEntity.entityId,
      description: `${existed ? "Updated" : "Filled in"} the sales case sheet for ${logEntity.label}`,
      metadata: {
        leadId: id,
        ...(lead.convertedClientId ? { clientId: lead.convertedClientId } : {}),
        caseSheet: true,
        changedFields,
      },
    });

    return NextResponse.json({ success: true, data: { data } });
  } catch (error) {
    logger.error("Save lead case sheet error:", error);
    return apiError(500, "Failed to save case sheet");
  }
}
