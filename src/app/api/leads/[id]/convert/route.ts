import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import { createClientSchema } from "@/lib/validations";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateClientCache } from "@/lib/cache/clients";
import { invalidateDashboardStats } from "@/lib/cache/dashboard-stats";
import { normalizeStoredData } from "@/lib/case-sheet/fields";
import { canConvertLead, canUseLeads, convertLeadSchema } from "@/lib/leads/constants";
import { getLeadCaller, notifyClientNeedsTeam } from "@/lib/leads/server";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

class AlreadyConvertedError extends Error {}

// POST: turn a lead into a client. Allowed for Directors / PMs and for the sales person
// working the lead (owner or creator), who has no access to the client pages and so cannot
// use POST /api/clients. The client is created the same way that route does (same fields and
// validation, same cache / realtime side effects), with no team unless a Director / PM picks one.
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");

    const caller = await getLeadCaller(ctx);
    if (!canUseLeads(caller)) return apiError(403, "Insufficient permissions");

    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead || !canConvertLead(caller, lead)) return apiError(404, "Lead not found");
    if (lead.convertedClientId) {
      return apiError(409, "This lead has already been converted to a client");
    }

    let body: unknown = {};
    try {
      const text = await request.text();
      if (text.trim()) body = JSON.parse(text);
    } catch {
      return apiError(400, "Invalid JSON body");
    }
    const parsedBody = convertLeadSchema.safeParse(body);
    if (!parsedBody.success) {
      return apiError(400, "Invalid input data", {
        details: parsedBody.error.issues.map((i) => i.message).join("; "),
      });
    }
    const input = parsedBody.data;

    // Sales onboards the client without a team; a Director / PM may choose one now
    let teamId: string | null = null;
    if (input.teamId) {
      if (!caller.isManagement) {
        return apiError(403, "Only directors and PMs can assign a team");
      }
      const team = await prisma.team.findUnique({
        where: { id: input.teamId },
        select: { id: true },
      });
      if (!team) return apiError(400, "Team not found");
      teamId = team.id;
    }

    // Sales cannot see the client list, so guard against onboarding the same business twice.
    // Directors / PMs create clients freely elsewhere, so they are not held to this.
    if (!caller.isManagement) {
      const email = input.email || lead.email;
      const duplicate = await prisma.client.findFirst({
        where: {
          OR: [
            { name: { equals: lead.name, mode: "insensitive" } },
            ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []),
          ],
        },
        select: { id: true },
      });
      if (duplicate) {
        return apiError(
          409,
          "A client with this name or email already exists. Ask a Director or Project Manager to link it.",
        );
      }
    }

    const sheet = normalizeStoredData(lead.caseSheet);
    const pocName = lead.contactName || (sheet.clientName ? String(sheet.clientName) : lead.name);
    const candidate = {
      name: lead.name,
      email: input.email || lead.email || (sheet.email ? String(sheet.email) : ""),
      phone: lead.phone,
      niche: input.niche || (sheet.industry ? String(sheet.industry) : ""),
      teamId,
      pointsOfContact: [{ name: pocName, email: lead.email, phone: lead.phone }],
      projectType: input.projectType ?? "",
      onboardingDate: input.onboardingDate ?? "",
      billingCycle: input.billingCycle ?? null,
    };
    const validated = createClientSchema.safeParse(candidate);
    if (!validated.success) {
      return apiError(400, "Invalid input data", {
        details: validated.error.issues.map((i) => i.message).join("; "),
      });
    }
    const v = validated.data;

    // Lead -> client, the case sheet copy and the lead's own update succeed or fail together
    let client;
    try {
      client = await prisma.$transaction(async (tx) => {
        // Claim the conversion so two requests can't both create a client
        const claim = await tx.lead.updateMany({
          where: { id, convertedClientId: null },
          data: { stage: "won", wonAt: lead.wonAt ?? new Date(), lostReason: null },
        });
        if (claim.count === 0) throw new AlreadyConvertedError();

        // Re-read the sheet now that the lead row is locked: a save that landed after the first
        // read must be part of the copy
        const fresh = await tx.lead.findUnique({ where: { id }, select: { caseSheet: true } });
        const sheetToCopy = normalizeStoredData(fresh?.caseSheet);

        const created = await tx.client.create({
          data: {
            name: v.name,
            email: v.email,
            company: v.company,
            phone: v.phone,
            address: v.address,
            niche: v.niche,
            teamId: v.teamId,
            pointsOfContact: v.pointsOfContact.map((poc) => ({
              name: poc.name,
              email: poc.email ?? null,
              phone: poc.phone ?? null,
              designation: poc.designation ?? null,
            })),
            invoiceFormat: v.projectType,
            startDate: new Date(v.onboardingDate),
            billingCycle: v.billingCycle ?? null,
          },
          include: { team: true },
        });

        if (Object.keys(sheetToCopy).length > 0) {
          await tx.clientCaseSheet.create({
            data: {
              clientId: created.id,
              data: sheetToCopy as Prisma.InputJsonObject,
              updatedById: ctx.userId,
              organizationId: created.organizationId,
            },
          });
        }

        await tx.lead.update({ where: { id }, data: { convertedClientId: created.id } });
        return created;
      });
    } catch (error) {
      if (error instanceof AlreadyConvertedError) {
        return apiError(409, "This lead has already been converted to a client");
      }
      throw error;
    }

    await createActivityLog({
      userId: ctx.userId,
      action: "created",
      entityType: "client",
      entityId: client.id,
      description: `Created client "${client.name}" from lead`,
      metadata: {
        clientId: client.id,
        leadId: id,
        name: client.name,
        teamId: client.teamId,
      },
      teamId: client.teamId || undefined,
    });
    await createActivityLog({
      userId: ctx.userId,
      action: "updated",
      entityType: "lead",
      entityId: id,
      description: `Converted lead "${lead.name}" to a client`,
      metadata: { leadId: id, clientId: client.id, fromStage: lead.stage },
    });

    await invalidateClientCache(client.teamId || undefined);
    await invalidateDashboardStats();
    try {
      await publish("clients:created", { client, userId: ctx.userId });
      if (client.teamId) {
        await publish(`clients:team:${client.teamId}`, { client, userId: ctx.userId });
      }
    } catch (error) {
      logger.error("Failed to publish client created event:", error);
    }

    // A Director / PM converting it picks the team themselves; for Sales the PMs are asked to
    if (!caller.isManagement) {
      await notifyClientNeedsTeam({ id: client.id, name: client.name });
    }

    return NextResponse.json(
      {
        success: true,
        data: { clientId: client.id, clientName: client.name },
        message: "Lead converted to a client",
      },
      { status: 201 },
    );
  } catch (error) {
    logger.error("Convert lead error:", error);
    return apiError(500, "Internal server error");
  }
}
