/**
 * Content-pipeline delays (pure: no database, no Node-only imports, safe for client code).
 *
 * Given the topics, reels and client-feedback rows of a set of clients, `computeWaitingItems`
 * works out every piece of work that is currently waiting, the stage it is stuck in, who
 * holds it, how long it has waited and how late that is. `attributeDelays` then adds the
 * waiting up per person and stage, `planNotifications` says who should be reminded or
 * escalated to, and `itemsVisibleTo` applies the access rule. The server module only loads
 * rows and calls these.
 *
 * "Waiting since" is the best time the data offers, not a recorded stage history:
 *  - topics and scripts: the topic row's `updatedAt` (any edit restarts the clock),
 *  - client approvals: the date staff logged the item as shared with the client,
 *  - editing: the auto-created edit task, or the last time QC / the client sent it back,
 *  - QC: the upload of the current video file,
 *  - ready to post: when QC / the client passed it.
 */
import { computeQcStatus, reviewsSince, QC_FUNCTIONS, type QcFunction } from "../qc/status";
import { functionsForTitle } from "../work-roles/resolve";
import {
  CLIENT_STAGES,
  DAY_MS,
  DEDUPE_PARAM,
  DUE_SOON_HOURS,
  ESCALATE_AFTER_DEADLINE_DAYS,
  ESCALATION_HEADS,
  HOUR_MS,
  ROLE_LABELS,
  SCRIPT_SHARE_LEAD_DAYS,
  SHOOT_STALE_AFTER_DAYS,
  STAGE_LABELS,
  STAGE_THRESHOLDS,
  type PipelineRole,
  type PipelineStage,
} from "./constants";
import {
  SEVERITY_RANK,
  type DelayAttribution,
  type DelayAttributionRow,
  type NotificationLevel,
  type PersonRef,
  type PipelineClientInput,
  type PipelineFeedbackInput,
  type PipelineInput,
  type PipelineItem,
  type PipelineOwner,
  type PipelineReelInput,
  type PipelineSeverity,
  type PipelineSummary,
  type PipelineTopicInput,
  type PlannedNotification,
} from "./types";

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

type DateLike = Date | string | null | undefined;

/** Epoch ms, or null for a missing / invalid date. */
function ms(value: DateLike): number | null {
  if (value == null || value === "") return null;
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

/**
 * A date-only deadline (stored as midnight UTC of that calendar day) means "by the end of that
 * day" in India time (IST = UTC+5:30), not "at 00:00", so an item is not overdue on its due day.
 * Values that carry a real time of day are left as they are.
 */
const IST_DAY_END_FROM_UTC_MIDNIGHT_MS = DAY_MS - (5 * 60 + 30) * 60 * 1000;
export function deadlineEnd(t: number | null): number | null {
  if (t == null) return null;
  return t % DAY_MS === 0 ? t + IST_DAY_END_FROM_UTC_MIDNIGHT_MS : t;
}

function maxMs(...values: (number | null | undefined)[]): number | null {
  let best: number | null = null;
  for (const v of values) if (v != null && (best == null || v > best)) best = v;
  return best;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** "YYYY-MM" of a date (UTC). */
export function monthKeyOf(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** [from, to) of a "YYYY-MM" month in epoch ms (UTC), or null when the key is malformed. */
export function monthWindow(month: string): { from: number; to: number } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return { from: Date.UTC(y, mo - 1, 1), to: Date.UTC(y, mo, 1) };
}

const owner = (role: PipelineRole, person: PersonRef | null): PipelineOwner => ({
  role,
  userId: person?.id ?? null,
  name: person?.name ?? null,
});

/** One owner per person, or a single empty-seat owner when nobody holds the role. */
function ownersFrom(role: PipelineRole, people: PersonRef[]): PipelineOwner[] {
  return people.length > 0 ? people.map((p) => owner(role, p)) : [owner(role, null)];
}

// ---------------------------------------------------------------------------
// heads (who is the Content Head / Editing Head for a client)
// ---------------------------------------------------------------------------

export interface MembershipRow {
  userId: string;
  name: string | null;
  teamId: string;
  title: string | null;
}

/**
 * People holding a head function for a client's team. Heads of the client's own team win;
 * the Editing Head usually sits on a shared editing team, so when the client's team has
 * none the organization-wide holders are used.
 */
export function resolveHeads(
  memberships: readonly MembershipRow[],
  teamId: string | null,
  fn: "content_head" | "editing_head",
): PersonRef[] {
  const holders = memberships.filter((m) => functionsForTitle(m.title).includes(fn));
  const pick = (rows: readonly MembershipRow[]) => {
    const seen = new Map<string, PersonRef>();
    for (const m of rows) if (!seen.has(m.userId)) seen.set(m.userId, { id: m.userId, name: m.name });
    return [...seen.values()];
  };
  const onTeam = teamId ? pick(holders.filter((m) => m.teamId === teamId)) : [];
  return onTeam.length > 0 ? onTeam : pick(holders);
}

// ---------------------------------------------------------------------------
// severity
// ---------------------------------------------------------------------------

/**
 * Stages where the waiting item has a hard date that replaces the age rule. A script being
 * written for a shoot three weeks away, or a video with an edit due date next week, is not
 * late just because it has sat there a few days.
 */
const DEADLINE_GOVERNED_STAGES: readonly PipelineStage[] = ["script_writing", "editing", "posting"];

export interface SeverityResult {
  severity: PipelineSeverity;
  waitedDays: number;
  /** Epoch ms the item turned (or will turn) overdue. */
  overdueFrom: number;
  /** Days past `overdueFrom`; 0 when not overdue. */
  overdueDays: number;
}

/**
 * Severity of an item that entered `stage` at `since` and has an optional hard deadline.
 *  - by age: at least `dueSoonDays` -> due soon, `overdueDays` -> overdue, `escalateDays` -> escalate,
 *  - by deadline: within DUE_SOON_HOURS -> due soon, past it -> overdue, ESCALATE_AFTER_DEADLINE_DAYS
 *    past it -> escalate.
 * In deadline-governed stages a deadline alone decides; elsewhere the worse of the two wins.
 */
export function evaluateSeverity(
  stage: PipelineStage,
  since: number,
  dueAt: number | null,
  now: number,
): SeverityResult {
  const t = STAGE_THRESHOLDS[stage];
  const waitedDays = Math.max(0, (now - since) / DAY_MS);
  const ageOverdueFrom = since + t.overdueDays * DAY_MS;

  const byAge = (): PipelineSeverity =>
    waitedDays >= t.escalateDays
      ? "escalate"
      : waitedDays >= t.overdueDays
        ? "overdue"
        : waitedDays >= t.dueSoonDays
          ? "due_soon"
          : "ok";

  const byDeadline = (): PipelineSeverity => {
    if (dueAt == null) return "ok";
    const late = now - dueAt;
    if (late >= ESCALATE_AFTER_DEADLINE_DAYS * DAY_MS) return "escalate";
    if (late > 0) return "overdue";
    if (-late <= DUE_SOON_HOURS * HOUR_MS) return "due_soon";
    return "ok";
  };

  let severity: PipelineSeverity;
  let overdueFrom: number;
  if (dueAt != null && DEADLINE_GOVERNED_STAGES.includes(stage)) {
    severity = byDeadline();
    overdueFrom = dueAt;
  } else if (dueAt != null) {
    const a = byAge();
    const d = byDeadline();
    severity = SEVERITY_RANK[a] >= SEVERITY_RANK[d] ? a : d;
    overdueFrom = Math.min(ageOverdueFrom, dueAt);
  } else {
    severity = byAge();
    overdueFrom = ageOverdueFrom;
  }

  return {
    severity,
    waitedDays,
    overdueFrom,
    overdueDays: Math.max(0, (now - overdueFrom) / DAY_MS),
  };
}

// ---------------------------------------------------------------------------
// classification
// ---------------------------------------------------------------------------

interface Candidate {
  stage: PipelineStage;
  subjectType: "topic" | "reel";
  subjectId: string;
  title: string;
  month: string | null;
  /** Topic id the item opens in My Work. */
  topicId: string | null;
  owners: PipelineOwner[];
  unassigned: boolean;
  since: number;
  dueAt: number | null;
}

type FeedbackIndex = Map<string, PipelineFeedbackInput>;

const feedbackTime = (f: PipelineFeedbackInput) => ms(f.sharedAt) ?? ms(f.createdAt) ?? 0;

/** Newest feedback record per subject (`<type>:<id>`). */
export function indexLatestFeedback(rows: readonly PipelineFeedbackInput[]): FeedbackIndex {
  const index: FeedbackIndex = new Map();
  for (const row of rows) {
    const key = `${row.subjectType}:${row.subjectId}`;
    const current = index.get(key);
    if (!current || feedbackTime(row) > feedbackTime(current)) index.set(key, row);
  }
  return index;
}

/** Shared with the client and not answered yet ("No response" is still waiting). */
const isAwaitingClient = (f: PipelineFeedbackInput | undefined): f is PipelineFeedbackInput =>
  !!f && (f.response === "pending" || f.response === "no_response");

function classifyTopic(
  client: PipelineClientInput,
  topic: PipelineTopicInput,
  feedback: FeedbackIndex,
  nowMs: number,
  nowMonth: string,
): Candidate | null {
  const status = lc(topic.status);
  const scriptStatus = lc(topic.scriptStatus);
  if (status === "rejected" || status === "on_hold") return null;

  // A scheduled shoot sets the script deadline (SRD Stage 5: shared 3 days before the shoot)
  const shootMs = ms(topic.shoot?.date);
  const upcomingShoot =
    topic.shoot != null &&
    lc(topic.shoot.status) === "scheduled" &&
    shootMs != null &&
    shootMs >= nowMs - SHOOT_STALE_AFTER_DAYS * DAY_MS;
  const scriptDeadline = upcomingShoot
    ? deadlineEnd(shootMs! - SCRIPT_SHARE_LEAD_DAYS * DAY_MS)
    : null;

  // Topics planned for a later month are not in play yet, unless a shoot is already booked
  if (topic.month > nowMonth && !upcomingShoot) return null;

  const base = {
    subjectType: "topic" as const,
    subjectId: topic.id,
    title: topic.name,
    month: topic.month,
    topicId: topic.id,
  };
  const updated = ms(topic.updatedAt) ?? nowMs;
  const clientOwner = [owner("client", null)];

  const scriptFb = feedback.get(`script:${topic.id}`);
  if (isAwaitingClient(scriptFb) && scriptStatus !== "rejected" && scriptStatus !== "on_hold") {
    return {
      ...base,
      stage: "script_client_approval",
      owners: clientOwner,
      unassigned: false,
      since: feedbackTime(scriptFb),
      dueAt: scriptDeadline,
    };
  }
  const topicFb = feedback.get(`topic:${topic.id}`);
  if (isAwaitingClient(topicFb) && status !== "approved") {
    return {
      ...base,
      stage: "topic_client_approval",
      owners: clientOwner,
      unassigned: false,
      since: feedbackTime(topicFb),
      dueAt: null,
    };
  }

  if (status === "in_review") {
    return {
      ...base,
      stage: "topic_review",
      owners: ownersFrom("content_head", client.contentHeads),
      unassigned: false,
      since: updated,
      dueAt: null,
    };
  }

  if (scriptStatus === "rejected" || scriptStatus === "on_hold") return null;

  if (scriptStatus === "in_review") {
    return {
      ...base,
      stage: "script_review",
      owners: ownersFrom("content_head", client.contentHeads),
      unassigned: false,
      since: updated,
      dueAt: scriptDeadline,
    };
  }

  if (scriptStatus === "draft" || scriptStatus === "changes_requested") {
    // Writing only starts once someone owns it or the topic is approved
    if (!topic.scriptWriter && status !== "approved") return null;
    return {
      ...base,
      stage: "script_writing",
      owners: topic.scriptWriter
        ? [owner("script_writer", topic.scriptWriter)]
        : ownersFrom("content_head", client.contentHeads),
      unassigned: !topic.scriptWriter,
      since: updated,
      dueAt: scriptDeadline,
    };
  }

  return null;
}

function classifyReel(
  client: PipelineClientInput,
  reel: PipelineReelInput,
  feedback: FeedbackIndex,
  nowMs: number,
): Candidate | null {
  const status = lc(reel.videoStatus) || "not_started";
  if (status === "posted") return null;

  const uploadedMs = ms(reel.videoUploadedAt);
  const reviews = reviewsSince(reel.qcReviews, reel.videoUploadedAt);
  const qc = computeQcStatus(reviews);

  // Feedback / approvals that predate the current video file belong to an older cut
  const fbRaw = feedback.get(`reel:${reel.id}`);
  const fb = fbRaw && (uploadedMs == null || feedbackTime(fbRaw) >= uploadedMs) ? fbRaw : undefined;
  const approvedAtMs = ms(reel.clientApprovedAt);
  const reelAnswerFresh = uploadedMs == null || approvedAtMs == null || approvedAtMs >= uploadedMs;
  const clientApproved =
    (reel.clientApprovalStatus === "approved" && reelAnswerFresh) || fb?.response === "approved";
  const clientChanges =
    (reel.clientApprovalStatus === "changes_requested" && reelAnswerFresh) ||
    fb?.response === "changes_requested";
  const clientChangesAt = clientChanges
    ? maxMs(
        reel.clientApprovalStatus === "changes_requested" ? approvedAtMs : null,
        fb?.response === "changes_requested" ? (ms(fb.respondedAt) ?? feedbackTime(fb)) : null,
      )
    : null;

  const topicId = reel.clientTopicId;
  const base = {
    subjectType: "reel" as const,
    subjectId: reel.id,
    title: reel.title,
    month: null,
    topicId,
  };
  const updated = ms(reel.updatedAt) ?? nowMs;
  const created = ms(reel.createdAt) ?? nowMs;
  const task = reel.editTask;
  const taskCreated = ms(task?.createdAt);

  const qcChangesAt =
    qc.status === "changes_requested"
      ? maxMs(
          ...QC_FUNCTIONS.map((fn) =>
            qc.latest[fn]?.decision === "changes_requested" ? ms(qc.latest[fn]!.createdAt) : null,
          ),
        )
      : null;

  // 1. Editing: not yet submitted, or sent back by QC / the client
  const editingStatus = status === "not_started" || status === "in_editing";
  if (editingStatus || qc.status === "changes_requested" || (clientChanges && !clientApproved)) {
    const sentBackAt = maxMs(qcChangesAt, clientChangesAt);
    const since =
      maxMs(taskCreated, sentBackAt) ?? (status === "in_editing" ? updated : created);
    // The task's due date is the first-pass deadline; a rework has no stated one
    const firstPass = sentBackAt == null || (taskCreated != null && taskCreated >= sentBackAt);
    const dueAt = firstPass && task && !ms(task.completedAt) ? deadlineEnd(ms(task.dueDate)) : null;
    return {
      ...base,
      stage: "editing",
      owners: reel.editor
        ? [owner("video_editor", reel.editor)]
        : ownersFrom("editing_head", client.editingHeads),
      unassigned: !reel.editor,
      since,
      dueAt,
    };
  }

  // 2. Internal QC: both heads still have to approve
  if ((status === "in_qc" || status === "stashed") && qc.status !== "passed") {
    let pending: QcFunction[] = QC_FUNCTIONS.filter((fn) => qc.latest[fn]?.decision !== "approved");
    let exclude: string | null = null;
    if (pending.length === 0) {
      // Both approved but by the same person: the other head's approval is still needed
      pending = [...QC_FUNCTIONS];
      exclude = qc.latest.editing_head?.reviewerId ?? null;
    }
    const heads: PipelineOwner[] = pending.flatMap((fn) => {
      const people = (fn === "editing_head" ? client.editingHeads : client.contentHeads).filter(
        (p) => p.id !== exclude,
      );
      return ownersFrom(fn, people);
    });
    const lastChange = maxMs(
      ...reviews.filter((r) => r.decision === "changes_requested").map((r) => ms(r.createdAt)),
    );
    return {
      ...base,
      stage: "qc",
      owners: heads,
      unassigned: false,
      since: maxMs(uploadedMs, lastChange, ms(task?.completedAt)) ?? updated,
      dueAt: null,
    };
  }

  // 3. Shared with the client and not answered
  if (isAwaitingClient(fb) && !clientApproved) {
    return {
      ...base,
      stage: "client_approval",
      owners: [owner("client", null)],
      unassigned: false,
      since: feedbackTime(fb),
      dueAt: null,
    };
  }

  // 4. Passed QC / approved but not live yet: with the social media manager
  const qcPassedAt =
    qc.status === "passed" ? maxMs(...QC_FUNCTIONS.map((fn) => ms(qc.latest[fn]?.createdAt))) : null;
  const since =
    maxMs(
      qcPassedAt,
      clientApproved ? approvedAtMs : null,
      fb?.response === "approved" ? (ms(fb.respondedAt) ?? feedbackTime(fb)) : null,
      ms(reel.completedDate),
      ms(reel.deliveredDate),
    ) ?? updated;
  return {
    ...base,
    stage: "posting",
    owners: [owner("social_media_manager", client.socialMediaManager)],
    unassigned: false,
    since,
    dueAt: deadlineEnd(ms(reel.nextPostDate)),
  };
}

// ---------------------------------------------------------------------------
// waiting items
// ---------------------------------------------------------------------------

function linkFor(stage: PipelineStage, clientId: string, topicId: string | null): string {
  const trackerLink = `/clients/${clientId}/tracker`;
  if (CLIENT_STAGES.includes(stage) || stage === "posting") return trackerLink;
  return topicId ? `/my-work/topics/${clientId}/${topicId}` : trackerLink;
}

/** Heads for this stage plus the project managers, minus anyone who already holds the item. */
function escalationTargets(
  stage: PipelineStage,
  client: PipelineClientInput,
  pms: PersonRef[],
  owners: PipelineOwner[],
): PipelineOwner[] {
  const heldBy = new Set(owners.map((o) => o.userId).filter((id): id is string => !!id));
  const targets: PipelineOwner[] = [];
  const seen = new Set<string>();
  const add = (o: PipelineOwner) => {
    if (!o.userId || heldBy.has(o.userId) || seen.has(o.userId)) return;
    seen.add(o.userId);
    targets.push(o);
  };
  for (const role of ESCALATION_HEADS[stage]) {
    const people = role === "content_head" ? client.contentHeads : client.editingHeads;
    people.forEach((p) => add(owner(role, p)));
  }
  pms.forEach((p) => add(owner("project_manager", p)));
  return targets;
}

/**
 * Everything currently waiting, worst first (severity, then longest wait). `ok` items are
 * included: they are waiting, just not late yet.
 */
export function computeWaitingItems(input: PipelineInput, now: Date): PipelineItem[] {
  const nowMs = now.getTime();
  const nowMonth = monthKeyOf(now);
  const items: PipelineItem[] = [];

  for (const client of input.clients) {
    const feedback = indexLatestFeedback(client.feedback);
    const candidates: Candidate[] = [];
    for (const topic of client.topics) {
      const c = classifyTopic(client, topic, feedback, nowMs, nowMonth);
      if (c) candidates.push(c);
    }
    for (const reel of client.reels) {
      const c = classifyReel(client, reel, feedback, nowMs);
      if (c) candidates.push(c);
    }

    for (const c of candidates) {
      // A wait cannot start in the future (clock skew, a backdated "shared" date)
      const since = Math.min(c.since, nowMs);
      const sev = evaluateSeverity(c.stage, since, c.dueAt, nowMs);
      items.push({
        key: `${c.stage}.${c.subjectId}`,
        stage: c.stage,
        stageLabel: STAGE_LABELS[c.stage],
        severity: sev.severity,
        subjectType: c.subjectType,
        subjectId: c.subjectId,
        title: c.title,
        clientId: client.id,
        clientName: client.name,
        month: c.month,
        owners: c.owners,
        internal: !CLIENT_STAGES.includes(c.stage),
        unassigned: c.unassigned,
        waitingSince: new Date(since).toISOString(),
        waitingDays: round1(sev.waitedDays),
        dueAt: c.dueAt == null ? null : new Date(c.dueAt).toISOString(),
        overdueFrom: new Date(sev.overdueFrom).toISOString(),
        overdueDays: round1(sev.overdueDays),
        escalatesTo: escalationTargets(c.stage, client, input.projectManagers, c.owners),
        link: linkFor(c.stage, client.id, c.topicId),
      });
    }
  }

  return items.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      b.waitingDays - a.waitingDays ||
      a.key.localeCompare(b.key),
  );
}

export function summarizeItems(items: readonly PipelineItem[]): PipelineSummary {
  const summary: PipelineSummary = {
    total: items.length,
    bySeverity: { ok: 0, due_soon: 0, overdue: 0, escalate: 0 },
    byStage: {},
    internalOverdue: 0,
    clientOverdue: 0,
  };
  for (const item of items) {
    summary.bySeverity[item.severity]++;
    summary.byStage[item.stage] = (summary.byStage[item.stage] ?? 0) + 1;
    if (SEVERITY_RANK[item.severity] >= SEVERITY_RANK.overdue) {
      if (item.internal) summary.internalOverdue++;
      else summary.clientOverdue++;
    }
  }
  return summary;
}

// ---------------------------------------------------------------------------
// delay attribution
// ---------------------------------------------------------------------------

const ownerKeyOf = (o: PipelineOwner) => o.userId ?? `role:${o.role}`;

/**
 * Days of waiting per owner and stage inside a month ("YYYY-MM"), for the items that are
 * waiting now. Each item's wait is the overlap of [waitingSince, now] with the month; its
 * delay is the overlap of [overdueFrom, now]. Every owner of an item is credited its full
 * days (two heads who both still have to approve are both holding it up). The totals count
 * each item once and split internal delay from delay caused by the client (SRD rule 9).
 *
 * Only work that is still waiting is covered: finished waits are not stored anywhere.
 */
export function attributeDelays(
  items: readonly PipelineItem[],
  month: string,
  now: Date,
): DelayAttribution {
  const window = monthWindow(month) ?? { from: 0, to: 0 };
  const end = Math.min(window.to, now.getTime());
  const overlapDays = (startIso: string) => {
    const start = Math.max(new Date(startIso).getTime(), window.from);
    return end > start ? (end - start) / DAY_MS : 0;
  };

  const rows = new Map<string, DelayAttributionRow>();
  const totals = {
    internalOverdueDays: 0,
    clientOverdueDays: 0,
    internalWaitingDays: 0,
    clientWaitingDays: 0,
  };

  for (const item of items) {
    const waiting = overlapDays(item.waitingSince);
    if (waiting <= 0) continue;
    const overdue = Math.min(waiting, overlapDays(item.overdueFrom));

    if (item.internal) {
      totals.internalWaitingDays += waiting;
      totals.internalOverdueDays += overdue;
    } else {
      totals.clientWaitingDays += waiting;
      totals.clientOverdueDays += overdue;
    }

    for (const o of item.owners) {
      const ownerKey = ownerKeyOf(o);
      const rowKey = `${ownerKey}|${item.stage}`;
      const row = rows.get(rowKey) ?? {
        ownerKey,
        userId: o.userId,
        role: o.role,
        name: o.name,
        stage: item.stage,
        items: 0,
        waitingDays: 0,
        overdueDays: 0,
      };
      row.items++;
      row.waitingDays += waiting;
      row.overdueDays += overdue;
      rows.set(rowKey, row);
    }
  }

  return {
    month,
    from: new Date(window.from).toISOString(),
    to: new Date(window.to).toISOString(),
    rows: [...rows.values()]
      .map((r) => ({ ...r, waitingDays: round1(r.waitingDays), overdueDays: round1(r.overdueDays) }))
      .sort((a, b) => b.overdueDays - a.overdueDays || b.waitingDays - a.waitingDays),
    totals: {
      internalOverdueDays: round1(totals.internalOverdueDays),
      clientOverdueDays: round1(totals.clientOverdueDays),
      internalWaitingDays: round1(totals.internalWaitingDays),
      clientWaitingDays: round1(totals.clientWaitingDays),
    },
  };
}

// ---------------------------------------------------------------------------
// who can see what
// ---------------------------------------------------------------------------

export interface PipelineViewer {
  userId: string;
  /** Directors and Project Managers. */
  seesAll: boolean;
  /** Clients of the teams this person manages. */
  managedClientIds: Iterable<string>;
}

/** Everything for management, the managed teams' clients for a team manager, else only own items. */
export function itemsVisibleTo(items: readonly PipelineItem[], viewer: PipelineViewer): PipelineItem[] {
  if (viewer.seesAll) return [...items];
  const managed = new Set(viewer.managedClientIds);
  return items.filter(
    (item) =>
      managed.has(item.clientId) || item.owners.some((o) => o.userId === viewer.userId),
  );
}

/** Items a single person currently holds. */
export function itemsHeldBy(items: readonly PipelineItem[], userId: string): PipelineItem[] {
  return items.filter((item) => item.owners.some((o) => o.userId === userId));
}

// ---------------------------------------------------------------------------
// reminders / escalation
// ---------------------------------------------------------------------------

/** Stages that are an approval someone must give, so the bell shows them as approval requests. */
const APPROVAL_STAGES: readonly PipelineStage[] = [
  "topic_review",
  "topic_client_approval",
  "script_review",
  "script_client_approval",
  "qc",
  "client_approval",
];

/** The tag that marks a notification as the `level` message about `itemKey`. */
export function dedupeKeyFor(level: NotificationLevel, itemKey: string): string {
  return `${level}.${itemKey}`;
}

/** Notification link carrying the dedupe key as a query parameter. */
export function linkWithDedupe(link: string, dedupeKey: string): string {
  return `${link}${link.includes("?") ? "&" : "?"}${DEDUPE_PARAM}=${dedupeKey}`;
}

/** `userId|link`: how an already-sent notification is recognised. */
export const sentKey = (userId: string, link: string) => `${userId}|${link}`;

/** A hard deadline inside the next DUE_SOON_HOURS, not yet missed. */
function deadlineApproaching(item: PipelineItem, nowMs: number): boolean {
  if (!item.dueAt) return false;
  const left = new Date(item.dueAt).getTime() - nowMs;
  return left >= 0 && left <= DUE_SOON_HOURS * HOUR_MS;
}

/**
 * People to remind about an item: the people holding it. When the client holds it (or nobody
 * does), the project managers are the ones who chase.
 */
function remindees(item: PipelineItem): PipelineOwner[] {
  const own = item.owners.filter((o) => o.userId && o.role !== "client");
  if (own.length > 0) return own;
  return item.escalatesTo.filter((o) => o.role === "project_manager");
}

function describeHolders(item: PipelineItem): string {
  if (!item.internal) return "waiting on the client";
  const names = item.owners.map((o) => o.name || ROLE_LABELS[o.role]);
  const list = [...new Set(names)].join(", ");
  return item.unassigned ? `unassigned (${list} to assign)` : `with ${list}`;
}

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/**
 * Notifications the current state calls for. Pure and idempotent: the same input always
 * yields the same plan, and each entry carries a `dedupeKey` (also appended to its link) so
 * the caller can skip what it already sent. Nothing is planned for `ok` items.
 *  - overdue or worse: a reminder to the owner(s),
 *  - escalate: an escalation to the stage's head and the project managers,
 *  - a hard deadline within DUE_SOON_HOURS: a heads-up to the owner(s).
 */
export function planNotifications(items: readonly PipelineItem[], now: Date): PlannedNotification[] {
  const nowMs = now.getTime();
  const planned: PlannedNotification[] = [];
  const seen = new Set<string>();

  const push = (item: PipelineItem, level: NotificationLevel, people: PipelineOwner[]) => {
    const dedupeKey = dedupeKeyFor(level, item.key);
    const link = linkWithDedupe(item.link, dedupeKey);
    const heading =
      level === "escalation" ? "Escalation" : level === "reminder" ? "Overdue" : "Due soon";
    const detail = `"${item.title}" for ${item.clientName} has been in "${item.stageLabel}" for ${days(item.waitingDays)}, ${describeHolders(item)}.`;
    for (const person of people) {
      if (!person.userId) continue;
      const id = sentKey(person.userId, link);
      if (seen.has(id)) continue;
      seen.add(id);
      planned.push({
        userId: person.userId,
        level,
        dedupeKey,
        itemKey: item.key,
        type: APPROVAL_STAGES.includes(item.stage) ? "APPROVAL_REQUESTED" : "TASK_ASSIGNED",
        title: `${heading}: ${item.stageLabel}`,
        message: detail,
        link,
      });
    }
  };

  for (const item of items) {
    if (item.severity === "ok") continue;
    if (SEVERITY_RANK[item.severity] >= SEVERITY_RANK.overdue) {
      push(item, "reminder", remindees(item));
      if (item.severity === "escalate") push(item, "escalation", item.escalatesTo);
    } else if (deadlineApproaching(item, nowMs)) {
      push(item, "due_soon", remindees(item));
    }
  }
  return planned;
}

/** Drop what was already sent (`sent` holds `sentKey(userId, link)` of earlier notifications). */
export function dropAlreadySent(
  planned: readonly PlannedNotification[],
  sent: ReadonlySet<string>,
): PlannedNotification[] {
  return planned.filter((p) => !sent.has(sentKey(p.userId, p.link)));
}
