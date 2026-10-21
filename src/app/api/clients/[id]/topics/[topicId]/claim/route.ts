import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import { canAccessClientData } from "@/lib/board/access";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { getWorkFunctions } from "@/lib/work-roles/server";
import { isManagementRole } from "@/lib/work-roles/resolve";
import { clientTeamIds } from "@/lib/clients/team-ids";
import { WRITER_EDITABLE_SCRIPT_STATUSES, WRITER_SCRIPT_STATUSES } from "@/lib/client-topics/constants";

type RouteContext = { params: Promise<{ id: string; topicId: string }> };

// POST - a script writer on the client's team claims an unassigned topic from the queue.
// Directors, Project Managers and the team's manager assign writers through the topic PUT
// instead, so they can't claim for themselves here.
export async function POST(_request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId, topicId } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");
    if (ctx.isSuperAdmin) return apiError(403, "Insufficient permissions");

    // Beyond the role, the caller must be assigned to this client
    if (!(await canAccessClientData(ctx.userId, ctx.role, clientId))) {
      return apiError(404, "Client not found");
    }
    if (isManagementRole(ctx.role)) {
      return apiError(403, "Managers assign script writers instead of claiming topics");
    }

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { name: true, teamId: true, isClosed: true },
    });
    if (!client) return apiError(404, "Client not found");
    if (client.isClosed) return apiError(409, "This client is closed");

    // Only a script writer on THIS client's team works its queue (no team => no queue)
    const teamIds = await clientTeamIds(clientId);
    const functions = await getWorkFunctions(ctx.userId, { teamIds });
    if (!functions.has("script_writer")) {
      return apiError(403, "Only a script writer on this client's team can claim its topics");
    }
    const membership = await prisma.teamMembership.findFirst({
      where: { teamId: { in: teamIds }, userId: ctx.userId },
      select: { role: true },
    });
    if (membership?.role === "manager") {
      return apiError(403, "Team managers assign script writers instead of claiming topics");
    }

    const topic = await prisma.clientTopic.findFirst({
      where: { id: topicId, clientId },
      select: { id: true, name: true, status: true, scriptStatus: true, scriptWriterId: true },
    });
    if (!topic) return apiError(404, "Topic not found");
    if (topic.status === "rejected") return apiError(409, "This topic was rejected");
    if (!WRITER_EDITABLE_SCRIPT_STATUSES.includes(topic.scriptStatus)) {
      return apiError(409, "This script is locked, so only a manager can assign it");
    }

    // Conditional update: of two writers claiming at once, only one matches scriptWriterId: null
    const { count } = await prisma.clientTopic.updateMany({
      where: {
        id: topicId,
        clientId,
        scriptWriterId: null,
        status: { not: "rejected" },
        scriptStatus: { in: [...WRITER_EDITABLE_SCRIPT_STATUSES] },
      },
      data: { scriptWriterId: ctx.userId },
    });
    if (count === 0) {
      return apiError(409, "Someone else has already taken this topic");
    }

    await createActivityLog({
      userId: ctx.userId,
      action: "claimed",
      entityType: "client_topic",
      entityId: topicId,
      description: `Claimed the script for "${topic.name}" (${client.name})`,
      metadata: { clientId },
      teamId: client.teamId ?? undefined,
    });

    return NextResponse.json({ success: true, data: { id: topicId, scriptWriterId: ctx.userId } });
  } catch (error) {
    logger.error("Claim client topic error:", error);
    return apiError(500, "Internal server error");
  }
}

// DELETE - the current writer hands a topic they claimed back to the queue, while its
// script is still draft or in review
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId, topicId } = await context.params;
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");
    if (ctx.isSuperAdmin) return apiError(403, "Insufficient permissions");

    if (!(await canAccessClientData(ctx.userId, ctx.role, clientId))) {
      return apiError(404, "Client not found");
    }

    const topic = await prisma.clientTopic.findFirst({
      where: { id: topicId, clientId },
      select: {
        name: true,
        scriptWriterId: true,
        scriptStatus: true,
        client: { select: { name: true, teamId: true } },
      },
    });
    if (!topic) return apiError(404, "Topic not found");
    if (topic.scriptWriterId !== ctx.userId) {
      return apiError(403, "Only the topic's current script writer can release it");
    }
    if (!WRITER_SCRIPT_STATUSES.includes(topic.scriptStatus)) {
      return apiError(409, "This script is past draft or review, so only a manager can reassign it");
    }

    // Still conditional on being the writer, in case a manager reassigned it a moment ago
    const { count } = await prisma.clientTopic.updateMany({
      where: {
        id: topicId,
        clientId,
        scriptWriterId: ctx.userId,
        scriptStatus: { in: [...WRITER_SCRIPT_STATUSES] },
      },
      data: { scriptWriterId: null },
    });
    if (count === 0) {
      return apiError(409, "This topic can no longer be released");
    }

    await createActivityLog({
      userId: ctx.userId,
      action: "released",
      entityType: "client_topic",
      entityId: topicId,
      description: `Released the script for "${topic.name}" (${topic.client.name}) back to the queue`,
      metadata: { clientId },
      teamId: topic.client.teamId ?? undefined,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Release client topic error:", error);
    return apiError(500, "Internal server error");
  }
}
