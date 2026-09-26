import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { clientIdFilter, resolveRequestScope, type RequestScope } from "./_scope";
import { getRequestCounts, topicScopeFilter } from "./_counts";

const TABS = ["approvals", "reschedules", "comments", "uploads"] as const;
type Tab = (typeof TABS)[number];

const ACTION_TAKE = 50;
const HISTORY_TAKE = 20;

async function loadReschedules(scope: RequestScope) {
  const cf = clientIdFilter(scope);
  const select = {
    id: true,
    shootId: true,
    clientId: true,
    originalDate: true,
    requestedDate: true,
    reason: true,
    status: true,
    responseNote: true,
    resolvedAt: true,
    resolvedById: true,
    createdAt: true,
    client: { select: { id: true, name: true, company: true } },
    shoot: {
      select: {
        id: true,
        title: true,
        date: true,
        status: true,
        duration: true,
        timeSlot: true,
      },
    },
  } as const;

  const [pending, resolved] = await Promise.all([
    prisma.shootRescheduleRequest.findMany({
      // A request whose shoot was already postponed/cancelled elsewhere is stale
      where: { status: "pending", shoot: { status: "scheduled" }, ...cf },
      orderBy: { createdAt: "asc" },
      take: ACTION_TAKE,
      select,
    }),
    prisma.shootRescheduleRequest.findMany({
      where: { status: { not: "pending" }, ...cf },
      orderBy: { resolvedAt: "desc" },
      take: HISTORY_TAKE,
      select,
    }),
  ]);

  const resolverIds = [
    ...new Set(resolved.map((r) => r.resolvedById).filter(Boolean)),
  ] as string[];
  const resolvers = resolverIds.length
    ? await prisma.user.findMany({
        where: { id: { in: resolverIds } },
        select: { id: true, name: true },
      })
    : [];
  const nameById = new Map(resolvers.map((u) => [u.id, u.name]));

  return {
    pending,
    resolved: resolved.map((r) => ({
      ...r,
      resolvedByName: r.resolvedById ? nameById.get(r.resolvedById) ?? null : null,
    })),
  };
}

async function loadApprovals(scope: RequestScope) {
  const cf = clientIdFilter(scope);
  const tf = topicScopeFilter(scope);

  const reelSelect = {
    id: true,
    topics: true,
    clientId: true,
    clientApprovalStatus: true,
    clientApprovalNote: true,
    clientApprovedAt: true,
    topic: { select: { name: true } },
    client: { select: { name: true } },
  } as const;
  const scriptSelect = {
    id: true,
    title: true,
    clientId: true,
    clientApprovalStatus: true,
    clientApprovalNote: true,
    clientApprovedAt: true,
    client: { select: { name: true } },
  } as const;
  const topicSelect = {
    id: true,
    name: true,
    clientApprovalStatus: true,
    clientApprovalNote: true,
    clientApprovedAt: true,
    shoot: {
      select: { clientId: true, title: true, client: { select: { name: true } } },
    },
  } as const;

  const order = { clientApprovedAt: "desc" as const };
  const changes = { clientApprovalStatus: "changes_requested" };
  const approved = { clientApprovalStatus: "approved" };

  const [
    reelsChanges,
    scriptsChanges,
    topicsChanges,
    reelsApproved,
    scriptsApproved,
    topicsApproved,
  ] = await Promise.all([
    prisma.reel.findMany({ where: { ...changes, ...cf }, orderBy: order, take: ACTION_TAKE, select: reelSelect }),
    prisma.script.findMany({ where: { ...changes, sharedWithClientAt: { not: null }, ...cf }, orderBy: order, take: ACTION_TAKE, select: scriptSelect }),
    prisma.topic.findMany({ where: { ...changes, ...tf }, orderBy: order, take: ACTION_TAKE, select: topicSelect }),
    prisma.reel.findMany({ where: { ...approved, ...cf }, orderBy: order, take: HISTORY_TAKE, select: reelSelect }),
    prisma.script.findMany({ where: { ...approved, sharedWithClientAt: { not: null }, ...cf }, orderBy: order, take: HISTORY_TAKE, select: scriptSelect }),
    prisma.topic.findMany({ where: { ...approved, ...tf }, orderBy: order, take: HISTORY_TAKE, select: topicSelect }),
  ]);

  type Item = {
    kind: "reel" | "script" | "topic";
    id: string;
    title: string;
    clientId: string | null;
    clientName: string | null;
    status: string | null;
    note: string | null;
    at: Date | null;
    href: string;
  };

  const reels = (rows: typeof reelsChanges): Item[] =>
    rows.map((r) => ({
      kind: "reel",
      id: r.id,
      title: r.topic?.name || r.topics || "Untitled reel",
      clientId: r.clientId,
      clientName: r.client?.name ?? null,
      status: r.clientApprovalStatus,
      note: r.clientApprovalNote,
      at: r.clientApprovedAt,
      href: `/clients/${r.clientId}`,
    }));
  const scripts = (rows: typeof scriptsChanges): Item[] =>
    rows.map((s) => ({
      kind: "script",
      id: s.id,
      title: s.title,
      clientId: s.clientId,
      clientName: s.client?.name ?? null,
      status: s.clientApprovalStatus,
      note: s.clientApprovalNote,
      at: s.clientApprovedAt,
      href: "/scripts",
    }));
  const topics = (rows: typeof topicsChanges): Item[] =>
    rows.map((t) => ({
      kind: "topic",
      id: t.id,
      title: t.name,
      clientId: t.shoot?.clientId ?? null,
      clientName: t.shoot?.client?.name ?? null,
      status: t.clientApprovalStatus,
      note: t.clientApprovalNote,
      at: t.clientApprovedAt,
      href: t.shoot?.clientId ? `/clients/${t.shoot.clientId}` : "/shoots",
    }));

  const byDateDesc = (a: Item, b: Item) =>
    (b.at ? +new Date(b.at) : 0) - (a.at ? +new Date(a.at) : 0);

  return {
    changesRequested: [
      ...reels(reelsChanges),
      ...scripts(scriptsChanges),
      ...topics(topicsChanges),
    ].sort(byDateDesc),
    approved: [
      ...reels(reelsApproved),
      ...scripts(scriptsApproved),
      ...topics(topicsApproved),
    ]
      .sort(byDateDesc)
      .slice(0, HISTORY_TAKE),
  };
}

async function loadComments(scope: RequestScope) {
  const cf = clientIdFilter(scope);

  // Reels that have at least one unseen client comment, most recent first
  const unseen = await prisma.contentComment.findMany({
    where: { isClientComment: true, staffSeenAt: null, reel: cf },
    orderBy: { createdAt: "desc" },
    select: { reelId: true },
    distinct: ["reelId"],
    take: ACTION_TAKE,
  });
  const reelIds = unseen.map((u) => u.reelId);
  if (reelIds.length === 0) return { threads: [] };

  const [reels, comments] = await Promise.all([
    prisma.reel.findMany({
      where: { id: { in: reelIds } },
      select: {
        id: true,
        topics: true,
        clientId: true,
        topic: { select: { name: true } },
        client: { select: { name: true } },
      },
    }),
    prisma.contentComment.findMany({
      where: { reelId: { in: reelIds } },
      orderBy: { createdAt: "asc" },
      take: 1000,
      select: {
        id: true,
        reelId: true,
        content: true,
        isClientComment: true,
        staffSeenAt: true,
        createdAt: true,
        author: { select: { id: true, name: true } },
      },
    }),
  ]);

  const reelById = new Map(reels.map((r) => [r.id, r]));
  const threads = reelIds
    .map((reelId) => {
      const reel = reelById.get(reelId);
      if (!reel) return null;
      return {
        reelId,
        clientId: reel.clientId,
        clientName: reel.client?.name ?? null,
        reelTitle: reel.topic?.name || reel.topics || "Untitled reel",
        comments: comments.filter((c) => c.reelId === reelId),
      };
    })
    .filter(Boolean);

  return { threads };
}

async function loadUploads(scope: RequestScope) {
  const cf = clientIdFilter(scope);
  const uploads = await prisma.asset.findMany({
    where: { clientCategory: { not: null }, ...cf },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      name: true,
      description: true,
      type: true,
      mimeType: true,
      fileSize: true,
      status: true,
      clientCategory: true,
      createdAt: true,
      clientId: true,
      client: { select: { id: true, name: true } },
      uploadedBy: { select: { id: true, name: true } },
    },
  });
  return { uploads };
}

export async function GET(request: NextRequest) {
  try {
    const resolved = await resolveRequestScope();
    if (resolved.response) return resolved.response;
    const scope = resolved.scope!;

    const tabParam = new URL(request.url).searchParams.get("tab") || "reschedules";
    if (!(TABS as readonly string[]).includes(tabParam)) {
      return NextResponse.json(
        { success: false, error: "Invalid tab" },
        { status: 400 },
      );
    }
    const tab = tabParam as Tab;

    const [counts, data] = await Promise.all([
      getRequestCounts(scope),
      tab === "reschedules"
        ? loadReschedules(scope)
        : tab === "approvals"
          ? loadApprovals(scope)
          : tab === "comments"
            ? loadComments(scope)
            : loadUploads(scope),
    ]);

    return NextResponse.json({ success: true, tab, counts, data });
  } catch (error) {
    logger.error("Client requests fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
