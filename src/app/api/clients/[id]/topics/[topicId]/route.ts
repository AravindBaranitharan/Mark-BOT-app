import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { canAccessClientData } from "@/lib/board/access";
import {
  MAX_SCRIPT_LENGTH,
  MAX_TOPIC_NAME,
  MAX_TOPIC_TYPE,
  TOPIC_STATUS_VALUES,
  WRITER_EDITABLE_SCRIPT_STATUSES,
  WRITER_SCRIPT_STATUSES,
  topicNameKey,
} from "@/lib/client-topics/constants";
import { recordTopicRevisions } from "@/lib/topic-revisions/record";

type RouteContext = { params: Promise<{ id: string; topicId: string }> };

const updateTopicSchema = z
  .object({
    name: z.string().trim().min(1).max(MAX_TOPIC_NAME),
    description: z.string().trim().max(5000).nullable(),
    status: z.enum(TOPIC_STATUS_VALUES),
    type: z.string().trim().max(MAX_TOPIC_TYPE).nullable(),
    script: z.string().max(MAX_SCRIPT_LENGTH).nullable(),
    scriptStatus: z.enum(TOPIC_STATUS_VALUES),
    shootId: z.string().min(1).nullable(),
    scriptWriterId: z.string().min(1).nullable(),
  })
  .partial();

// A topic with the pieces the script -> shoot -> reels flow needs
const flowInclude = {
  scriptWriter: { select: { id: true, name: true, email: true, avatar: true } },
  client: { select: { id: true, name: true, teamId: true } },
  shoot: {
    select: {
      id: true,
      title: true,
      date: true,
      status: true,
      location: true,
      duration: true,
      timeSlot: true,
    },
  },
  reels: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      videoStatus: true,
      createdAt: true,
      videoAsset: {
        select: { id: true, name: true, fileSize: true, mimeType: true },
      },
    },
  },
} as const;

// GET - one topic with its script, linked shoot and reels
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId, topicId } = await context.params;
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(session.user.role, "VIEW_CLIENTS")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }
    // Beyond the role, the caller must be assigned to this client (Directors and PMs see all)
    if (!(await canAccessClientData(session.user.id, session.user.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const topic = await prisma.clientTopic.findFirst({
      where: { id: topicId, clientId },
      include: flowInclude,
    });
    if (!topic) {
      return NextResponse.json({ success: false, error: "Topic not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: topic });
  } catch (error) {
    logger.error("Get client topic error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

// PATCH - edit a topic (status dropdown uses this)
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId, topicId } = await context.params;
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    // Beyond the role, the caller must be assigned to this client (Directors and PMs see all)
    if (!(await canAccessClientData(session.user.id, session.user.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }
    const canManage = hasPermission(session.user.role, "UPDATE_TOPIC");

    const parsed = updateTopicSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid input data", details: parsed.error.issues },
        { status: 400 },
      );
    }
    const data = parsed.data;

    const existing = await prisma.clientTopic.findFirst({
      where: { id: topicId, clientId },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Topic not found" }, { status: 404 });
    }

    // Beyond managers, the topic's assigned script writer may write the script and move it
    // between draft and in-review. Approving or rejecting stays with managers.
    if (!canManage) {
      const onlyScriptFields = Object.keys(data).every((key) => key === "script" || key === "scriptStatus");
      if (existing.scriptWriterId !== session.user.id || !onlyScriptFields) {
        return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
      }
      if (!WRITER_EDITABLE_SCRIPT_STATUSES.includes(existing.scriptStatus)) {
        return NextResponse.json(
          { success: false, error: "This script has been approved, rejected or put on hold, so only a manager can change it" },
          { status: 409 },
        );
      }
      // The writer's right to the topic follows their team membership: re-check it now,
      // not just when they were assigned.
      const writerClient = await prisma.client.findUnique({
        where: { id: clientId },
        select: { teamId: true },
      });
      const stillOnTeam = writerClient?.teamId
        ? await prisma.teamMembership.findFirst({
            where: { teamId: writerClient.teamId, userId: session.user.id, user: { isActive: true } },
            select: { id: true },
          })
        : null;
      if (!stillOnTeam) {
        return NextResponse.json(
          { success: false, error: "You are no longer on this client's team" },
          { status: 403 },
        );
      }
      if (data.scriptStatus !== undefined && !WRITER_SCRIPT_STATUSES.includes(data.scriptStatus)) {
        return NextResponse.json(
          { success: false, error: "Only a manager can approve, reject or hold a script" },
          { status: 403 },
        );
      }
    }

    if (data.name !== undefined && topicNameKey(data.name) !== existing.nameKey) {
      const duplicate = await prisma.clientTopic.findFirst({
        where: {
          clientId,
          month: existing.month,
          nameKey: topicNameKey(data.name),
          NOT: { id: topicId },
        },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, error: "A topic with this name already exists for this month" },
          { status: 409 },
        );
      }
    }

    // The shoot can't change (or be unlinked) once the topic has uploaded reels: those reels
    // belong to the old shoot, and the topic would end up showing reels from a shoot it isn't on.
    if (data.shootId !== undefined && data.shootId !== existing.shootId) {
      const uploaded = await prisma.reel.count({
        where: { clientTopicId: topicId, videoAssetId: { not: null } },
      });
      if (uploaded > 0) {
        return NextResponse.json(
          { success: false, error: "Remove this topic's reels before changing its shoot" },
          { status: 409 },
        );
      }
    }

    // A linked shoot must be one of this client's own (the lookup is tenant-scoped too)
    if (data.shootId) {
      const shoot = await prisma.shoot.findFirst({
        where: { id: data.shootId, clientId },
        select: { id: true, status: true },
      });
      if (!shoot) {
        return NextResponse.json(
          { success: false, error: "Shoot not found for this client" },
          { status: 400 },
        );
      }
      if (shoot.status?.toLowerCase() === "cancelled") {
        return NextResponse.json(
          { success: false, error: "A cancelled shoot can't be linked to a topic" },
          { status: 400 },
        );
      }
    }

    // A script writer must be an active member of the team assigned to this client
    if (data.scriptWriterId) {
      const client = await prisma.client.findUnique({
        where: { id: clientId },
        select: { teamId: true },
      });
      const member = client?.teamId
        ? await prisma.teamMembership.findFirst({
            where: {
              teamId: client.teamId,
              userId: data.scriptWriterId,
              user: { isActive: true },
            },
            select: { id: true },
          })
        : null;
      if (!member) {
        return NextResponse.json(
          {
            success: false,
            error: client?.teamId
              ? "Script writer must be an active member of this client's team"
              : "Assign a team to this client before choosing a script writer",
          },
          { status: 400 },
        );
      }
    }

    let type = data.type;
    if (type) {
      const known = await prisma.clientTopic.findFirst({
        where: { clientId, type: { equals: type, mode: "insensitive" } },
        select: { type: true },
      });
      if (known?.type) type = known.type;
    }

    const topic = await prisma.clientTopic.update({
      where: { id: topicId },
      data: {
        ...(data.name !== undefined && { name: data.name, nameKey: topicNameKey(data.name) }),
        ...(data.description !== undefined && { description: data.description || null }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.type !== undefined && { type: type || null }),
        ...(data.script !== undefined && { script: data.script?.trim() ? data.script : null }),
        ...(data.scriptStatus !== undefined && { scriptStatus: data.scriptStatus }),
        ...(data.shootId !== undefined && { shootId: data.shootId }),
        ...(data.scriptWriterId !== undefined && { scriptWriterId: data.scriptWriterId }),
      },
      include: flowInclude,
    });

    // Version history for the script and the topic details. Never fails the save (it logs instead).
    await recordTopicRevisions(prisma, {
      topicId,
      before: existing,
      after: topic,
      userId: session.user.id,
    });

    return NextResponse.json({ success: true, data: topic });
  } catch (error) {
    // Two requests with the same name at once both pass the check above; the unique index catches the loser
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { success: false, error: "A topic with this name already exists for this month" },
        { status: 409 },
      );
    }
    logger.error("Update client topic error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

// DELETE - remove a topic
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId, topicId } = await context.params;
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(session.user.role, "DELETE_TOPIC")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }
    // Beyond the role, the caller must be assigned to this client (Directors and PMs see all)
    if (!(await canAccessClientData(session.user.id, session.user.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const { count } = await prisma.clientTopic.deleteMany({
      where: { id: topicId, clientId },
    });
    if (count === 0) {
      return NextResponse.json({ success: false, error: "Topic not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Delete client topic error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
