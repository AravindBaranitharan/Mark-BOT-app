import type { PrismaClient } from "@prisma/client";
import { prisma, prismaUnscoped } from "@/lib/db";
import { LIVE_POSTING_STATUSES } from "@/lib/notifications/live-video-milestone";
import { WRITER_EDITABLE_SCRIPT_STATUSES } from "@/lib/client-topics/constants";
import { reelEditorDisplayName } from "@/lib/reel-editor/rules";
import { editAutoKey } from "@/lib/board/auto-task-rules";
import {
  attributeDelays,
  computeWaitingItems,
  monthKeyOf,
  resolveHeads,
  summarizeItems,
  type MembershipRow,
} from "./delays";
import {
  DAY_MS,
  FEEDBACK_LOOKBACK_DAYS,
  MAX_FEEDBACK,
  MAX_REELS,
  MAX_TOPICS,
  REEL_LOOKBACK_DAYS,
  TOPIC_LOOKBACK_MONTHS,
} from "./constants";
import type {
  PersonRef,
  PipelineDelaysData,
  PipelineFeedbackInput,
  PipelineInput,
  PipelineItem,
  PipelineReelInput,
  PipelineTopicInput,
} from "./types";

export interface LoadOptions {
  /** Organization to load. Always required: it is stamped on every query. */
  organizationId: string;
  /**
   * Read through the unscoped client. Only for jobs with no session (the cron route), which
   * loops organizations itself. With a session, leave it off so the tenant client's own
   * organization filter applies as well.
   */
  unscoped?: boolean;
  /** Limit to one client. */
  clientId?: string;
  /** Limit to these clients (ignored when `clientId` is set). */
  clientIds?: string[];
  now?: Date;
}

const personOf = (u: { id: string; name: string | null } | null | undefined): PersonRef | null =>
  u ? { id: u.id, name: u.name } : null;

/** "YYYY-MM" `months` months before `now`. */
function monthsBack(now: Date, months: number): string {
  return monthKeyOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1)));
}

/** Gather the topic, reel and feedback rows the pipeline rules run over. */
export async function loadPipelineInput(opts: LoadOptions): Promise<PipelineInput> {
  const now = opts.now ?? new Date();
  const { organizationId } = opts;
  // The tenant client scopes itself by session; the unscoped one relies on the explicit
  // organizationId below and on every other query hanging off these clients.
  const db = (opts.unscoped ? prismaUnscoped : prisma) as unknown as PrismaClient;

  const clientFilter = opts.clientId
    ? { id: opts.clientId }
    : opts.clientIds
      ? { id: { in: opts.clientIds } }
      : {};

  const [clients, memberships, managers] = await Promise.all([
    db.client.findMany({
      where: { organizationId, isActive: true, isClosed: false, ...clientFilter },
      select: {
        id: true,
        name: true,
        teamId: true,
        socialMediaManagerAssignment: {
          select: { manager: { select: { id: true, name: true } } },
        },
      },
    }),
    db.teamMembership.findMany({
      where: { team: { organizationId }, user: { isActive: true, organizationId } },
      select: {
        teamId: true,
        title: true,
        user: { select: { id: true, name: true } },
      },
    }),
    db.user.findMany({
      where: { organizationId, isActive: true, role: { in: ["PROJECT_MANAGER", "DIRECTOR"] } },
      select: { id: true, name: true, role: true },
    }),
  ]);

  if (clients.length === 0) return { clients: [], projectManagers: [] };

  // Project managers chase and receive escalations; Directors only when there are none
  const pms = managers.filter((u) => u.role === "PROJECT_MANAGER");
  const projectManagers: PersonRef[] = (pms.length > 0 ? pms : managers).map((u) => ({
    id: u.id,
    name: u.name,
  }));

  const memberRows: MembershipRow[] = memberships.map((m) => ({
    userId: m.user.id,
    name: m.user.name,
    teamId: m.teamId,
    title: m.title,
  }));

  const clientIds = clients.map((c) => c.id);
  const reelSince = new Date(now.getTime() - REEL_LOOKBACK_DAYS * DAY_MS);
  const feedbackSince = new Date(now.getTime() - FEEDBACK_LOOKBACK_DAYS * DAY_MS);
  const topicFromMonth = monthsBack(now, TOPIC_LOOKBACK_MONTHS);

  const feedbackRows = await db.clientFeedback.findMany({
    where: { clientId: { in: clientIds }, createdAt: { gte: feedbackSince } },
    orderBy: { createdAt: "desc" },
    take: MAX_FEEDBACK,
    select: {
      clientId: true,
      subjectType: true,
      subjectId: true,
      sharedAt: true,
      response: true,
      respondedAt: true,
      createdAt: true,
    },
  });
  // Topics with an open client answer matter whatever their status
  const feedbackTopicIds = [
    ...new Set(
      feedbackRows
        .filter((f) => f.subjectType === "topic" || f.subjectType === "script")
        .map((f) => f.subjectId),
    ),
  ];

  const [topicRows, reelRows] = await Promise.all([
    db.clientTopic.findMany({
      where: {
        clientId: { in: clientIds },
        month: { gte: topicFromMonth },
        status: { notIn: ["rejected", "on_hold"] },
        OR: [
          { scriptStatus: { in: [...WRITER_EDITABLE_SCRIPT_STATUSES] } },
          { status: "in_review" },
          ...(feedbackTopicIds.length > 0 ? [{ id: { in: feedbackTopicIds } }] : []),
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: MAX_TOPICS,
      select: {
        id: true,
        clientId: true,
        name: true,
        month: true,
        status: true,
        scriptStatus: true,
        updatedAt: true,
        scriptWriter: { select: { id: true, name: true } },
        shoot: { select: { date: true, status: true } },
      },
    }),
    // Only the topic-driven flow: legacy reels without a topic never had a pipeline
    db.reel.findMany({
      where: {
        clientId: { in: clientIds },
        clientTopicId: { not: null },
        createdAt: { gte: reelSince },
        OR: [{ videoStatus: null }, { videoStatus: { not: "posted" } }],
      },
      orderBy: { updatedAt: "desc" },
      take: MAX_REELS,
      select: {
        id: true,
        clientId: true,
        topics: true,
        clientTopicId: true,
        videoStatus: true,
        videoEditor: true,
        videoEditorUser: { select: { id: true, name: true } },
        createdAt: true,
        updatedAt: true,
        completedDate: true,
        deliveredDate: true,
        clientApprovalStatus: true,
        clientApprovedAt: true,
        topic: { select: { name: true } },
        clientTopic: { select: { name: true } },
        videoAsset: { select: { createdAt: true } },
        qcReviews: {
          select: { id: true, reviewerId: true, reviewerFunction: true, decision: true, createdAt: true },
        },
      },
    }),
  ]);

  const reelIds = reelRows.map((r) => r.id);
  const [editTasks, postingRecords] = await Promise.all([
    reelIds.length > 0
      ? db.boardTask.findMany({
          where: { clientId: { in: clientIds }, autoKey: { in: reelIds.map(editAutoKey) } },
          select: { autoKey: true, createdAt: true, dueDate: true, completedAt: true },
        })
      : Promise.resolve([]),
    reelIds.length > 0
      ? db.clientPostingRecord.findMany({
          where: { clientId: { in: clientIds }, reelId: { in: reelIds }, status: { notIn: LIVE_POSTING_STATUSES } },
          select: { reelId: true, scheduledDate: true, plannedDate: true },
        })
      : Promise.resolve([]),
  ]);

  const taskByKey = new Map(editTasks.map((t) => [t.autoKey as string, t]));
  const nextPostByReel = new Map<string, Date>();
  for (const rec of postingRecords) {
    if (!rec.reelId) continue;
    const date = rec.plannedDate ?? rec.scheduledDate;
    const current = nextPostByReel.get(rec.reelId);
    if (!current || date < current) nextPostByReel.set(rec.reelId, date);
  }

  const topicsByClient = new Map<string, PipelineTopicInput[]>();
  for (const t of topicRows) {
    const list = topicsByClient.get(t.clientId) ?? [];
    list.push({
      id: t.id,
      name: t.name,
      month: t.month,
      status: t.status,
      scriptStatus: t.scriptStatus,
      scriptWriter: personOf(t.scriptWriter),
      updatedAt: t.updatedAt,
      shoot: t.shoot ? { date: t.shoot.date, status: t.shoot.status } : null,
    });
    topicsByClient.set(t.clientId, list);
  }

  const reelsByClient = new Map<string, PipelineReelInput[]>();
  for (const r of reelRows) {
    const task = taskByKey.get(editAutoKey(r.id));
    const list = reelsByClient.get(r.clientId) ?? [];
    list.push({
      id: r.id,
      title:
        r.clientTopic?.name?.trim() ||
        r.topic?.name?.trim() ||
        r.topics?.trim() ||
        reelEditorDisplayName(r) ||
        "Untitled reel",
      clientTopicId: r.clientTopicId,
      videoStatus: r.videoStatus,
      editor: personOf(r.videoEditorUser),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      completedDate: r.completedDate,
      deliveredDate: r.deliveredDate,
      videoUploadedAt: r.videoAsset?.createdAt ?? null,
      qcReviews: r.qcReviews,
      clientApprovalStatus: r.clientApprovalStatus,
      clientApprovedAt: r.clientApprovedAt,
      editTask: task
        ? { createdAt: task.createdAt, dueDate: task.dueDate, completedAt: task.completedAt }
        : null,
      nextPostDate: nextPostByReel.get(r.id) ?? null,
    });
    reelsByClient.set(r.clientId, list);
  }

  const feedbackByClient = new Map<string, PipelineFeedbackInput[]>();
  for (const f of feedbackRows) {
    const list = feedbackByClient.get(f.clientId) ?? [];
    list.push({
      subjectType: f.subjectType,
      subjectId: f.subjectId,
      sharedAt: f.sharedAt,
      response: f.response,
      respondedAt: f.respondedAt,
      createdAt: f.createdAt,
    });
    feedbackByClient.set(f.clientId, list);
  }

  return {
    projectManagers,
    clients: clients.map((c) => ({
      id: c.id,
      name: c.name,
      contentHeads: resolveHeads(memberRows, c.teamId, "content_head"),
      editingHeads: resolveHeads(memberRows, c.teamId, "editing_head"),
      socialMediaManager: personOf(c.socialMediaManagerAssignment?.manager),
      topics: topicsByClient.get(c.id) ?? [],
      reels: reelsByClient.get(c.id) ?? [],
      feedback: feedbackByClient.get(c.id) ?? [],
    })),
  };
}

export interface PipelineDelaysOptions extends LoadOptions {
  /** "YYYY-MM" the attribution covers; defaults to the current month. */
  month?: string;
}

/** Waiting items for the organization (or one client) plus the delay attribution for a month. */
export async function getPipelineDelays(opts: PipelineDelaysOptions): Promise<{
  data: PipelineDelaysData;
  items: PipelineItem[];
}> {
  const now = opts.now ?? new Date();
  const month = opts.month ?? monthKeyOf(now);
  const input = await loadPipelineInput({ ...opts, now });
  const items = computeWaitingItems(input, now);
  return {
    items,
    data: {
      generatedAt: now.toISOString(),
      month,
      clientId: opts.clientId ?? null,
      items,
      summary: summarizeItems(items),
      attribution: attributeDelays(items, month, now),
    },
  };
}
