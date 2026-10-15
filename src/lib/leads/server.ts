import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { TenantContext } from "@/lib/auth/tenant";
import { getWorkFunctions } from "@/lib/work-roles/server";
import { isManagementRole } from "@/lib/work-roles/resolve";
import { notifyUsers } from "@/lib/notifications/notify";
import { countAnswered, countVisibleFields, normalizeStoredData } from "@/lib/case-sheet/fields";
import type { LeadCaller } from "./constants";

/** Management role and sales function of the caller, the two things the leads module checks. */
export async function getLeadCaller(ctx: TenantContext): Promise<LeadCaller> {
  const isManagement = isManagementRole(ctx.role);
  // The sales job only counts for team roles: an Accountant or an unassigned user with a
  // "sales" title still has no business here
  const teamRole = ctx.role === "TEAM_MEMBER" || ctx.role === "TEAM_MANAGER";
  const isSales =
    ctx.isSuperAdmin || !teamRole ? false : (await getWorkFunctions(ctx.userId)).has("sales");
  return { userId: ctx.userId, isManagement, isSales };
}

/**
 * True when `userId` is an active user of the caller's organization who holds the sales
 * function. The Prisma client scopes the lookup to the caller's organization, so a foreign
 * or unknown id is simply not found.
 */
export async function isActiveSalesUser(userId: string): Promise<boolean> {
  if (!userId) return false;
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    select: { id: true },
  });
  if (!user) return false;
  return (await getWorkFunctions(userId)).has("sales");
}

/** Names for owner / creator ids (plain ids on the lead, so they are resolved here). */
export async function userNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (unique.length === 0) return new Map();
  const users = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true, email: true },
  });
  return new Map(users.map((u) => [u.id, u.name || u.email]));
}

/** Active Project Managers, or the Directors when there are none. */
async function managementRecipients(): Promise<string[]> {
  let recipients = await prisma.user.findMany({
    where: { role: "PROJECT_MANAGER", isActive: true },
    select: { id: true },
  });
  if (recipients.length === 0) {
    recipients = await prisma.user.findMany({
      where: { role: "DIRECTOR", isActive: true },
      select: { id: true },
    });
  }
  return recipients.map((u) => u.id);
}

/**
 * Call once when a lead has moved into "won": every active Project Manager (or the
 * Directors, if there are none) gets one notification to onboard the client. The caller
 * guarantees it only runs on the transition. Never throws, because the stage change has
 * already been saved.
 */
export async function notifyLeadWon(lead: { id: string; name: string }): Promise<void> {
  try {
    await notifyUsers(await managementRecipients(), {
      // No dedicated type exists; this is an action for the PM, so a task-style one fits
      type: "TASK_ASSIGNED",
      title: `Onboard ${lead.name}`,
      message: `${lead.name} was won by Sales. Review the case sheet and onboard them as a client.`,
      link: `/leads/${lead.id}`,
    });
  } catch (error) {
    logger.error("[leads] failed to notify the PM about a won lead:", error);
  }
}

/**
 * Call once after a sales person has turned a lead into a client themselves: the client has
 * no team yet, so the PMs (or Directors) are asked to assign one. Never throws.
 */
export async function notifyClientNeedsTeam(client: {
  id: string;
  name: string;
}): Promise<void> {
  try {
    await notifyUsers(await managementRecipients(), {
      type: "TASK_ASSIGNED",
      title: `Assign a team to ${client.name}`,
      message: `Sales onboarded ${client.name} as a new client. Assign a team so work can start.`,
      link: `/clients/${client.id}`,
    });
  } catch (error) {
    logger.error("[leads] failed to notify the PM about a new client:", error);
  }
}

interface LeadRow {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  stage: string;
  ownerId: string | null;
  caseSheet: unknown;
  notes: string | null;
  lostReason: string | null;
  wonAt: Date | null;
  createdById: string | null;
  convertedClientId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** The lead as the API returns it: ids resolved to names, case sheet reduced to its progress. */
export function serializeLead(lead: LeadRow, names: Map<string, string>) {
  const sheet = normalizeStoredData(lead.caseSheet);
  const { caseSheet: _caseSheet, ...rest } = lead;
  return {
    ...rest,
    owner: lead.ownerId ? { id: lead.ownerId, name: names.get(lead.ownerId) ?? "Unknown user" } : null,
    createdBy: lead.createdById
      ? { id: lead.createdById, name: names.get(lead.createdById) ?? "Unknown user" }
      : null,
    caseSheetAnswered: countAnswered(sheet),
    caseSheetTotal: countVisibleFields(sheet),
  };
}

/** Prisma filter for the leads the caller may see (same rule as canAccessLead). */
export function leadAccessWhere(caller: LeadCaller): Prisma.LeadWhereInput {
  if (caller.isManagement) return {};
  if (!caller.isSales) return { id: "__none__" };
  return { OR: [{ ownerId: caller.userId }, { ownerId: null, createdById: caller.userId }] };
}
