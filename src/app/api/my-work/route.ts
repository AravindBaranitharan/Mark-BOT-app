import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { getTenantContext } from "@/lib/auth/tenant";
import type { MyWork } from "@/lib/my-work/types";
import { WRITER_EDITABLE_SCRIPT_STATUSES } from "@/lib/client-topics/constants";
import { onTeamWhere, inAnyTeamWhere } from "@/lib/clients/team-scope";
import { isManagementRole } from "@/lib/work-roles/resolve";
import { scriptWriterTeamIds } from "@/lib/my-work/script-queue";
import { EDITOR_QUEUE_STATUSES } from "@/lib/reel-editor/rules";

const MAX_ITEMS = 50;

const PRIORITY_RANK: Record<string, number> = { URGENT: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };

// GET: what the signed-in user has to do — open Tasks-board cards assigned to
// them, topics they are the script writer for whose script isn't approved, and the
// unassigned topics of teams where they are a script writer (the shared queue).
export async function GET() {
  try {
    const ctx = await getTenantContext();
    if (!ctx) return apiError(401, "Unauthorized");

    // Nothing in a tenant is "assigned" to a platform super admin
    if (ctx.isSuperAdmin) {
      return NextResponse.json({
        success: true,
        data: { tasks: [], scriptTopics: [], editingReels: [], openScriptTopics: [] } satisfies MyWork,
      });
    }

    // Teams whose script queue they work: one query over their memberships, no per-team lookups
    const memberships = await prisma.teamMembership.findMany({
      where: { userId: ctx.userId, user: { isActive: true } },
      select: { teamId: true, role: true, title: true },
    });
    const queueTeamIds = isManagementRole(ctx.role) ? [] : scriptWriterTeamIds(memberships);

    const [taskRows, topicRows, openTopicRows, reelRows] = await Promise.all([
      prisma.boardTask.findMany({
        // Open cards roll forward each week, so don't filter on the week here
        where: {
          assigneeId: ctx.userId,
          column: { isDone: false },
          client: { isClosed: false },
        },
        select: {
          id: true,
          title: true,
          priority: true,
          dueDate: true,
          client: { select: { id: true, name: true } },
          column: { select: { id: true, name: true } },
        },
        // Soonest due date first (undated last), then the more urgent card. LOW..URGENT is the
        // enum order, so descending puts URGENT first.
        orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "desc" }],
        take: MAX_ITEMS,
      }),
      prisma.clientTopic.findMany({
        where: {
          scriptWriterId: ctx.userId,
          // Only scripts the writer can still work on (approved, rejected and held ones are locked)
          scriptStatus: { in: [...WRITER_EDITABLE_SCRIPT_STATUSES] },
          // A rejected topic is dead, so there's no script to write for it
          status: { not: "rejected" },
          client: {
            isClosed: false,
            // Their writing rights follow team membership, so a topic drops off once they leave
            ...onTeamWhere({ userId: ctx.userId, user: { isActive: true } }),
          },
        },
        select: {
          id: true,
          name: true,
          month: true,
          status: true,
          scriptStatus: true,
          script: true,
          client: { select: { id: true, name: true } },
        },
        // Oldest month first: anything overdue floats to the top
        orderBy: [{ month: "asc" }, { createdAt: "asc" }],
        take: MAX_ITEMS,
      }),
      queueTeamIds.length > 0
        ? prisma.clientTopic.findMany({
            where: {
              // Nobody owns it yet, it isn't dead and its script isn't locked (see canClaimTopic)
              scriptWriterId: null,
              scriptStatus: { in: [...WRITER_EDITABLE_SCRIPT_STATUSES] },
              status: { not: "rejected" },
              client: { isClosed: false, ...inAnyTeamWhere(queueTeamIds) },
            },
            select: {
              id: true,
              name: true,
              month: true,
              status: true,
              scriptStatus: true,
              script: true,
              client: { select: { id: true, name: true } },
            },
            orderBy: [{ month: "asc" }, { createdAt: "asc" }],
            take: MAX_ITEMS,
          })
        : Promise.resolve([]),
      // Reels assigned to them to edit that are still in editing or waiting on QC
      prisma.reel.findMany({
        where: {
          videoEditorId: ctx.userId,
          videoStatus: { in: [...EDITOR_QUEUE_STATUSES] },
          client: { isClosed: false },
        },
        select: {
          id: true,
          topics: true,
          videoStatus: true,
          clientTopicId: true,
          topic: { select: { name: true } },
          clientTopic: { select: { name: true } },
          client: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
        take: MAX_ITEMS,
      }),
    ]);

    // Each client's finishing column, for the "mark done" action
    const clientIds = [...new Set(taskRows.map((t) => t.client.id))];
    const doneColumns =
      clientIds.length > 0
        ? await prisma.boardColumn.findMany({
            where: { clientId: { in: clientIds }, isDone: true },
            orderBy: { position: "asc" },
            select: { id: true, clientId: true },
          })
        : [];
    const doneByClient = new Map<string, string>();
    for (const col of doneColumns) {
      if (!doneByClient.has(col.clientId)) doneByClient.set(col.clientId, col.id);
    }

    // Soonest due date first (undated last); the more urgent card wins a tie
    const tasks = taskRows
      .sort((a, b) => {
        const ad = a.dueDate ? a.dueDate.getTime() : Number.POSITIVE_INFINITY;
        const bd = b.dueDate ? b.dueDate.getTime() : Number.POSITIVE_INFINITY;
        if (ad !== bd) return ad < bd ? -1 : 1;
        return (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
      })
      .map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        dueDate: t.dueDate ? t.dueDate.toISOString() : null,
        client: t.client,
        column: t.column,
        doneColumnId: doneByClient.get(t.client.id) ?? null,
      }));

    const scriptTopics = topicRows.map(({ script, ...topic }) => ({
      ...topic,
      hasScript: !!script?.trim(),
    }));

    const openScriptTopics = openTopicRows.map(({ script, ...topic }) => ({
      ...topic,
      hasScript: !!script?.trim(),
    }));

    const editingReels = reelRows.map((r) => ({
      id: r.id,
      name: r.clientTopic?.name || r.topic?.name || r.topics?.trim() || "Untitled reel",
      videoStatus: r.videoStatus ?? "not_started",
      client: r.client,
      clientTopicId: r.clientTopicId,
    }));

    return NextResponse.json({
      success: true,
      data: { tasks, scriptTopics, editingReels, openScriptTopics } satisfies MyWork,
    });
  } catch (error) {
    logger.error("Get my work error:", error);
    return apiError(500, "Internal server error");
  }
}
