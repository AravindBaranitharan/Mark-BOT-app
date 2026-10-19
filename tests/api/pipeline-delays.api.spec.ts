/**
 * Content-pipeline delays, reminders and attribution.
 * The "pure" suites need no server or DB. The "HTTP" suite at the bottom needs the app
 * running; it only checks the auth gates and never reaches the database.
 */
import { test, expect } from "@playwright/test";
import {
  attributeDelays,
  computeWaitingItems,
  dedupeKeyFor,
  dropAlreadySent,
  evaluateSeverity,
  itemsHeldBy,
  itemsVisibleTo,
  linkWithDedupe,
  monthWindow,
  planNotifications,
  resolveHeads,
  sentKey,
  summarizeItems,
} from "../../src/lib/pipeline/delays";
import {
  CLIENT_STAGES,
  DAY_MS,
  DUE_SOON_HOURS,
  PIPELINE_STAGES,
  STAGE_THRESHOLDS,
} from "../../src/lib/pipeline/constants";
import type {
  PipelineClientInput,
  PipelineFeedbackInput,
  PipelineItem,
  PipelineReelInput,
  PipelineTopicInput,
} from "../../src/lib/pipeline/types";

const NOW = new Date("2026-10-19T10:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY_MS);
const ahead = (days: number) => new Date(NOW.getTime() + days * DAY_MS);
const person = (id: string) => ({ id, name: id.toUpperCase() });

const WRITER = person("w1");
const EDITOR = person("e1");
const CONTENT_HEAD = person("ch1");
const EDITING_HEAD = person("eh1");
const SMM = person("s1");
const PM = person("pm1");

function topic(over: Partial<PipelineTopicInput> = {}): PipelineTopicInput {
  return {
    id: "t1",
    name: "Why sleep matters",
    month: "2026-10",
    status: "approved",
    scriptStatus: "draft",
    scriptWriter: WRITER,
    updatedAt: ago(4),
    shoot: null,
    ...over,
  };
}

function reel(over: Partial<PipelineReelInput> = {}): PipelineReelInput {
  return {
    id: "r1",
    title: "Sleep reel",
    clientTopicId: "t1",
    videoStatus: "in_editing",
    editor: EDITOR,
    createdAt: ago(10),
    updatedAt: ago(6),
    completedDate: null,
    deliveredDate: null,
    videoUploadedAt: null,
    qcReviews: [],
    clientApprovalStatus: null,
    clientApprovedAt: null,
    editTask: null,
    nextPostDate: null,
    ...over,
  };
}

let rid = 0;
const review = (fn: "editing_head" | "content_head", decision: string, at: Date, reviewerId?: string) => ({
  id: `rv${++rid}`,
  reviewerId: reviewerId ?? (fn === "editing_head" ? "eh1" : "ch1"),
  reviewerFunction: fn,
  decision,
  createdAt: at,
});

const feedback = (over: Partial<PipelineFeedbackInput>): PipelineFeedbackInput => ({
  subjectType: "script",
  subjectId: "t1",
  sharedAt: ago(4),
  response: "pending",
  respondedAt: null,
  createdAt: ago(4),
  ...over,
});

function client(over: Partial<PipelineClientInput> = {}): PipelineClientInput {
  return {
    id: "c1",
    name: "Acme",
    contentHeads: [CONTENT_HEAD],
    editingHeads: [EDITING_HEAD],
    socialMediaManager: SMM,
    topics: [],
    reels: [],
    feedback: [],
    ...over,
  };
}

const run = (over: Partial<PipelineClientInput>, now = NOW) =>
  computeWaitingItems({ clients: [client(over)], projectManagers: [PM] }, now);

const only = (items: PipelineItem[]) => {
  expect(items).toHaveLength(1);
  return items[0];
};

// ---------------------------------------------------------------------------

test.describe("thresholds (constants)", () => {
  test("every stage has ordered, positive thresholds", () => {
    for (const stage of PIPELINE_STAGES) {
      const t = STAGE_THRESHOLDS[stage];
      expect(t.dueSoonDays).toBeGreaterThan(0);
      expect(t.dueSoonDays).toBeLessThanOrEqual(t.overdueDays);
      expect(t.overdueDays).toBeLessThan(t.escalateDays);
    }
  });

  test("script awaiting approval is overdue after 2 days (task default)", () => {
    expect(STAGE_THRESHOLDS.script_review.overdueDays).toBe(2);
  });
});

test.describe("evaluateSeverity", () => {
  const sev = (stage: Parameters<typeof evaluateSeverity>[0], waited: number, dueAt: Date | null = null) =>
    evaluateSeverity(stage, NOW.getTime() - waited * DAY_MS, dueAt ? dueAt.getTime() : null, NOW.getTime());

  test("age thresholds step ok -> due soon -> overdue -> escalate", () => {
    expect(sev("script_review", 0.5).severity).toBe("ok");
    expect(sev("script_review", 1).severity).toBe("due_soon");
    expect(sev("script_review", 1.9).severity).toBe("due_soon");
    expect(sev("script_review", 2).severity).toBe("overdue");
    expect(sev("script_review", 3.9).severity).toBe("overdue");
    expect(sev("script_review", 4).severity).toBe("escalate");
  });

  test("each stage honours its own thresholds", () => {
    for (const stage of PIPELINE_STAGES) {
      const t = STAGE_THRESHOLDS[stage];
      expect(sev(stage, t.overdueDays).severity).toBe("overdue");
      expect(sev(stage, t.escalateDays).severity).toBe("escalate");
    }
  });

  test("overdue days count from the overdue point", () => {
    const r = sev("script_review", 3);
    expect(r.overdueDays).toBeCloseTo(1, 5);
    expect(sev("script_review", 1).overdueDays).toBe(0);
  });

  test("a deadline decides in deadline-governed stages, however long it has waited", () => {
    // writing a script for a shoot ten days away is not late after 6 days
    expect(sev("script_writing", 6, ahead(10)).severity).toBe("ok");
    expect(sev("script_writing", 1, ahead(DUE_SOON_HOURS / 48)).severity).toBe("due_soon");
    expect(sev("script_writing", 1, ago(1 / 24)).severity).toBe("overdue");
    expect(sev("script_writing", 1, ago(2)).severity).toBe("escalate");
  });

  test("elsewhere a deadline can only make it worse", () => {
    expect(sev("script_review", 3, ahead(10)).severity).toBe("overdue");
    expect(sev("script_review", 0.1, ago(0.5)).severity).toBe("overdue");
    expect(sev("script_review", 0.1, ago(3)).severity).toBe("escalate");
  });
});

test.describe("topics and scripts", () => {
  test("an assigned writer holds a draft script; severity follows the wait", () => {
    const item = only(run({ topics: [topic()] }));
    expect(item.stage).toBe("script_writing");
    expect(item.owners).toEqual([{ role: "script_writer", userId: "w1", name: "W1" }]);
    expect(item.internal).toBe(true);
    expect(item.unassigned).toBe(false);
    expect(item.waitingDays).toBe(4);
    expect(item.severity).toBe("overdue");
    expect(item.link).toBe("/my-work/topics/c1/t1");
    // content head and PM are the escalation path; the owner is never in it
    expect(item.escalatesTo.map((o) => o.userId)).toEqual(["ch1", "pm1"]);
  });

  test("changes requested sends the script back to the writer", () => {
    const item = only(run({ topics: [topic({ scriptStatus: "changes_requested", updatedAt: ago(1) })] }));
    expect(item.stage).toBe("script_writing");
    expect(item.severity).toBe("ok");
  });

  test("an approved topic nobody is writing is held by the content head, flagged unassigned", () => {
    const item = only(run({ topics: [topic({ scriptWriter: null })] }));
    expect(item.unassigned).toBe(true);
    expect(item.owners.map((o) => [o.role, o.userId])).toEqual([["content_head", "ch1"]]);
  });

  test("a topic that is neither approved nor assigned is not waiting on a script yet", () => {
    expect(run({ topics: [topic({ status: "draft", scriptWriter: null })] })).toHaveLength(0);
  });

  test("script in review waits on the content head", () => {
    const item = only(run({ topics: [topic({ scriptStatus: "in_review", updatedAt: ago(2.5) })] }));
    expect(item.stage).toBe("script_review");
    expect(item.owners[0]).toMatchObject({ role: "content_head", userId: "ch1" });
    expect(item.severity).toBe("overdue");
    expect(item.escalatesTo.map((o) => o.userId)).toEqual(["pm1"]);
  });

  test("script review turns into an escalation after 4 days", () => {
    const item = only(run({ topics: [topic({ scriptStatus: "in_review", updatedAt: ago(4.5) })] }));
    expect(item.severity).toBe("escalate");
  });

  test("an empty content head seat keeps the item and falls back to the PMs for chasing", () => {
    const item = only(run({ contentHeads: [], topics: [topic({ scriptStatus: "in_review", updatedAt: ago(3) })] }));
    expect(item.owners).toEqual([{ role: "content_head", userId: null, name: null }]);
    const planned = planNotifications([item], NOW);
    expect(planned.map((p) => p.userId)).toEqual(["pm1"]);
  });

  test("approved, rejected and on-hold scripts and topics are not waiting", () => {
    expect(run({ topics: [topic({ scriptStatus: "approved" })] })).toHaveLength(0);
    expect(run({ topics: [topic({ scriptStatus: "rejected" })] })).toHaveLength(0);
    expect(run({ topics: [topic({ scriptStatus: "on_hold" })] })).toHaveLength(0);
    expect(run({ topics: [topic({ status: "rejected" })] })).toHaveLength(0);
    expect(run({ topics: [topic({ status: "on_hold" })] })).toHaveLength(0);
  });

  test("topic in review waits on the content head", () => {
    const item = only(run({ topics: [topic({ status: "in_review", scriptWriter: null, updatedAt: ago(3) })] }));
    expect(item.stage).toBe("topic_review");
    expect(item.severity).toBe("overdue");
  });

  test("next month's topics are not in play unless a shoot is booked", () => {
    expect(run({ topics: [topic({ month: "2026-11" })] })).toHaveLength(0);
    const withShoot = topic({ month: "2026-11", shoot: { date: ahead(20), status: "scheduled" } });
    expect(run({ topics: [withShoot] })).toHaveLength(1);
  });

  test("a scheduled shoot puts the script deadline 3 days before it (SRD Stage 5)", () => {
    const shootDate = ahead(5);
    const item = only(run({ topics: [topic({ updatedAt: ago(4), shoot: { date: shootDate, status: "scheduled" } })] }));
    expect(new Date(item.dueAt!).getTime()).toBe(shootDate.getTime() - 3 * DAY_MS);
    // 4 days into a script whose deadline is 2 days out is still fine
    expect(item.severity).toBe("ok");
  });

  test("a script still unwritten close to the shoot is due soon, then overdue, then escalated", () => {
    const at = (shootInDays: number) =>
      only(run({ topics: [topic({ updatedAt: ago(1), shoot: { date: ahead(shootInDays), status: "scheduled" } })] }));
    expect(at(3.5).severity).toBe("due_soon"); // deadline in 12h
    expect(at(2.9).severity).toBe("overdue"); // deadline passed
    expect(at(1).severity).toBe("escalate"); // two days late
  });

  test("completed, cancelled and stale shoots set no script deadline", () => {
    for (const shoot of [
      { date: ahead(5), status: "completed" },
      { date: ahead(5), status: "cancelled" },
      { date: ago(30), status: "scheduled" },
    ]) {
      expect(only(run({ topics: [topic({ shoot })] })).dueAt).toBeNull();
    }
  });

  test("a script shared with the client and unanswered waits on the client, not the team", () => {
    const item = only(
      run({
        topics: [topic({ scriptStatus: "approved", scriptWriter: WRITER })],
        feedback: [feedback({})],
      }),
    );
    expect(item.stage).toBe("script_client_approval");
    expect(item.internal).toBe(false);
    expect(item.owners).toEqual([{ role: "client", userId: null, name: null }]);
    expect(item.waitingDays).toBe(4);
    expect(item.severity).toBe("overdue");
    expect(item.link).toBe("/clients/c1/tracker");
    expect(CLIENT_STAGES).toContain(item.stage);
  });

  test('"no response" still counts as waiting; an answer ends the wait', () => {
    const base = { topics: [topic({ scriptStatus: "approved" })] };
    expect(only(run({ ...base, feedback: [feedback({ response: "no_response" })] })).stage).toBe(
      "script_client_approval",
    );
    expect(run({ ...base, feedback: [feedback({ response: "approved", respondedAt: ago(1) })] })).toHaveLength(0);
  });

  test("only the newest feedback record per subject counts", () => {
    const rows = [
      feedback({ sharedAt: ago(6), createdAt: ago(6), response: "changes_requested", respondedAt: ago(5) }),
      feedback({ sharedAt: ago(1), createdAt: ago(1), response: "pending" }),
    ];
    const item = only(run({ topics: [topic({ scriptStatus: "approved" })], feedback: rows }));
    expect(item.waitingDays).toBe(1);
    const later = [
      feedback({ sharedAt: ago(6), createdAt: ago(6), response: "pending" }),
      feedback({ sharedAt: ago(5), createdAt: ago(5), response: "approved", respondedAt: ago(4) }),
    ];
    expect(run({ topics: [topic({ scriptStatus: "approved" })], feedback: later })).toHaveLength(0);
  });

  test("a topic pending client approval is client-held until approved", () => {
    const fb = feedback({ subjectType: "topic" });
    const item = only(run({ topics: [topic({ status: "in_review", scriptWriter: null })], feedback: [fb] }));
    expect(item.stage).toBe("topic_client_approval");
    expect(item.internal).toBe(false);
  });
});

test.describe("reels", () => {
  test("an assigned editor holds a reel in editing", () => {
    const item = only(run({ reels: [reel()] }));
    expect(item.stage).toBe("editing");
    expect(item.owners[0]).toMatchObject({ role: "video_editor", userId: "e1" });
    expect(item.waitingDays).toBe(6);
    expect(item.severity).toBe("overdue");
    expect(item.escalatesTo.map((o) => o.userId)).toEqual(["eh1", "pm1"]);
  });

  test("an unassigned reel is held by the editing head", () => {
    const item = only(run({ reels: [reel({ editor: null })] }));
    expect(item.unassigned).toBe(true);
    expect(item.owners[0]).toMatchObject({ role: "editing_head", userId: "eh1" });
  });

  test("the edit task's due date is the editing deadline", () => {
    const task = { createdAt: ago(2), dueDate: ago(1), completedAt: null };
    const item = only(run({ reels: [reel({ editTask: task })] }));
    expect(item.waitingDays).toBe(2);
    expect(item.severity).toBe("overdue");
    expect(item.overdueFrom).toBe(ago(1).toISOString());
    const future = only(run({ reels: [reel({ editTask: { ...task, dueDate: ahead(5) } })] }));
    expect(future.severity).toBe("ok");
  });

  test("a finished edit task sets no deadline", () => {
    const task = { createdAt: ago(2), dueDate: ago(1), completedAt: ago(1) };
    expect(only(run({ reels: [reel({ editTask: task })] })).dueAt).toBeNull();
  });

  test("a video in QC waits on both heads", () => {
    const item = only(run({ reels: [reel({ videoStatus: "in_qc", videoUploadedAt: ago(3) })] }));
    expect(item.stage).toBe("qc");
    expect(item.owners.map((o) => o.userId).sort()).toEqual(["ch1", "eh1"]);
    expect(item.waitingDays).toBe(3);
    expect(item.severity).toBe("overdue");
  });

  test("once one head approved, only the other still holds it", () => {
    const item = only(
      run({
        reels: [
          reel({
            videoStatus: "in_qc",
            videoUploadedAt: ago(3),
            qcReviews: [review("editing_head", "approved", ago(1))],
          }),
        ],
      }),
    );
    expect(item.owners.map((o) => o.userId)).toEqual(["ch1"]);
  });

  test("approvals of an older cut are ignored after a new upload", () => {
    const item = only(
      run({
        reels: [
          reel({
            videoStatus: "in_qc",
            videoUploadedAt: ago(1),
            qcReviews: [review("editing_head", "approved", ago(5)), review("content_head", "approved", ago(5), "ch2")],
          }),
        ],
      }),
    );
    expect(item.stage).toBe("qc");
    expect(item.owners).toHaveLength(2);
    expect(item.waitingDays).toBe(1);
  });

  test("one person approving as both heads leaves the other seat's holders pending", () => {
    const item = only(
      run({
        contentHeads: [CONTENT_HEAD, person("ch2")],
        reels: [
          reel({
            videoStatus: "in_qc",
            videoUploadedAt: ago(3),
            qcReviews: [
              review("editing_head", "approved", ago(2), "ch1"),
              review("content_head", "approved", ago(2), "ch1"),
            ],
          }),
        ],
      }),
    );
    expect(item.stage).toBe("qc");
    expect(item.owners.map((o) => o.userId)).not.toContain("ch1");
  });

  test("changes requested in QC send it back to the editor from that moment", () => {
    const item = only(
      run({
        reels: [
          reel({
            videoStatus: "in_qc",
            videoUploadedAt: ago(3),
            qcReviews: [review("content_head", "changes_requested", ago(1))],
          }),
        ],
      }),
    );
    expect(item.stage).toBe("editing");
    expect(item.owners[0]).toMatchObject({ role: "video_editor", userId: "e1" });
    expect(item.waitingDays).toBe(1);
  });

  test("a video that passed QC is ready to post with the social media manager", () => {
    const item = only(
      run({
        reels: [
          reel({
            videoStatus: "stashed",
            videoUploadedAt: ago(6),
            qcReviews: [review("editing_head", "approved", ago(5)), review("content_head", "approved", ago(3))],
          }),
        ],
      }),
    );
    expect(item.stage).toBe("posting");
    expect(item.owners[0]).toMatchObject({ role: "social_media_manager", userId: "s1" });
    expect(item.waitingDays).toBe(3);
    expect(item.severity).toBe("ok");
    expect(item.link).toBe("/clients/c1/tracker");
  });

  test("a passed post whose scheduled date has gone by is overdue", () => {
    const item = only(
      run({
        reels: [
          reel({
            videoStatus: "completed",
            completedDate: ago(2),
            nextPostDate: ago(1),
            qcReviews: [review("editing_head", "approved", ago(2)), review("content_head", "approved", ago(2))],
          }),
        ],
      }),
    );
    expect(item.severity).toBe("overdue");
    expect(item.dueAt).toBe(ago(1).toISOString());
  });

  test("a passed video shared with the client and unanswered waits on the client", () => {
    const passed = [review("editing_head", "approved", ago(6)), review("content_head", "approved", ago(6))];
    const item = only(
      run({
        reels: [reel({ videoStatus: "completed", videoUploadedAt: ago(7), qcReviews: passed })],
        feedback: [feedback({ subjectType: "reel", subjectId: "r1" })],
      }),
    );
    expect(item.stage).toBe("client_approval");
    expect(item.internal).toBe(false);
    expect(item.waitingDays).toBe(4);
    expect(item.severity).toBe("overdue");
  });

  test("client approval moves the reel on to posting; changes send it to the editor", () => {
    const passed = [review("editing_head", "approved", ago(6)), review("content_head", "approved", ago(6))];
    const base = { videoStatus: "completed", videoUploadedAt: ago(7), qcReviews: passed };
    const approved = only(
      run({
        reels: [reel(base)],
        feedback: [feedback({ subjectType: "reel", subjectId: "r1", response: "approved", respondedAt: ago(2) })],
      }),
    );
    expect(approved.stage).toBe("posting");
    expect(approved.waitingDays).toBe(2);

    const changes = only(
      run({
        reels: [reel(base)],
        feedback: [
          feedback({ subjectType: "reel", subjectId: "r1", response: "changes_requested", respondedAt: ago(1) }),
        ],
      }),
    );
    expect(changes.stage).toBe("editing");
    expect(changes.owners[0].userId).toBe("e1");
  });

  test("client approval recorded on the reel row itself is honoured", () => {
    const passed = [review("editing_head", "approved", ago(6)), review("content_head", "approved", ago(6))];
    const item = only(
      run({
        reels: [
          reel({
            videoStatus: "completed",
            videoUploadedAt: ago(7),
            qcReviews: passed,
            clientApprovalStatus: "approved",
            clientApprovedAt: ago(1),
          }),
        ],
      }),
    );
    expect(item.stage).toBe("posting");
    expect(item.waitingDays).toBe(1);
  });

  test("feedback shared before the current video was uploaded is ignored", () => {
    const passed = [review("editing_head", "approved", ago(0.5)), review("content_head", "approved", ago(0.5))];
    const item = only(
      run({
        reels: [reel({ videoStatus: "stashed", videoUploadedAt: ago(1), qcReviews: passed })],
        feedback: [feedback({ subjectType: "reel", subjectId: "r1", sharedAt: ago(4) })],
      }),
    );
    expect(item.stage).toBe("posting");
  });

  test("posted reels are done", () => {
    expect(run({ reels: [reel({ videoStatus: "posted" })] })).toHaveLength(0);
  });
});

test.describe("ordering and summary", () => {
  test("worst first, then longest wait", () => {
    const items = run({
      topics: [
        topic({ id: "a", updatedAt: ago(1) }),
        topic({ id: "b", updatedAt: ago(6) }),
        topic({ id: "c", updatedAt: ago(4) }),
      ],
    });
    expect(items.map((i) => i.subjectId)).toEqual(["b", "c", "a"]);
  });

  test("summary splits internal from client lateness", () => {
    const items = run({
      topics: [topic({ id: "a", updatedAt: ago(4) }), topic({ id: "b", scriptStatus: "approved" })],
      feedback: [feedback({ subjectId: "b" })],
    });
    const s = summarizeItems(items);
    expect(s.total).toBe(2);
    expect(s.internalOverdue).toBe(1);
    expect(s.clientOverdue).toBe(1);
    expect(s.bySeverity.overdue).toBe(2);
    expect(s.byStage.script_writing).toBe(1);
  });
});

test.describe("attributeDelays", () => {
  test("credits the owner with the days waited and the days overdue in the month", () => {
    const items = run({ topics: [topic({ updatedAt: ago(4) })] });
    const a = attributeDelays(items, "2026-10", NOW);
    expect(a.rows).toHaveLength(1);
    expect(a.rows[0]).toMatchObject({
      ownerKey: "w1",
      role: "script_writer",
      stage: "script_writing",
      items: 1,
      waitingDays: 4,
      overdueDays: 1,
    });
    expect(a.totals.internalWaitingDays).toBe(4);
    expect(a.totals.internalOverdueDays).toBe(1);
    expect(a.totals.clientOverdueDays).toBe(0);
  });

  test("a wait is cut at the month boundaries", () => {
    const started = new Date("2026-09-28T10:00:00Z");
    const items = run({ topics: [topic({ month: "2026-09", updatedAt: started })] });
    expect(items[0].severity).toBe("escalate");

    const sept = attributeDelays(items, "2026-09", NOW);
    expect(sept.rows[0].waitingDays).toBe(2.6); // Sep 28 10:00 -> Oct 1 00:00
    expect(sept.rows[0].overdueDays).toBe(0); // overdue only from Oct 1 10:00

    const oct = attributeDelays(items, "2026-10", NOW);
    expect(oct.rows[0].waitingDays).toBe(18.4); // Oct 1 00:00 -> Oct 19 10:00
    expect(oct.rows[0].overdueDays).toBe(18);

    const nov = attributeDelays(items, "2026-11", NOW);
    expect(nov.rows).toHaveLength(0);
  });

  test("a wait that began after the month ended is not in it", () => {
    const items = run({ topics: [topic({ updatedAt: ago(4) })] });
    expect(attributeDelays(items, "2026-09", NOW).rows).toHaveLength(0);
  });

  test("client delay is kept apart from internal delay", () => {
    const items = run({
      topics: [topic({ id: "a", updatedAt: ago(4) }), topic({ id: "b", scriptStatus: "approved" })],
      feedback: [feedback({ subjectId: "b", sharedAt: ago(6), createdAt: ago(6) })],
    });
    const a = attributeDelays(items, "2026-10", NOW);
    expect(a.totals.internalOverdueDays).toBe(1);
    expect(a.totals.clientOverdueDays).toBe(3); // 6 days waited, overdue after 3
    const clientRow = a.rows.find((r) => r.role === "client")!;
    expect(clientRow.ownerKey).toBe("role:client");
    expect(clientRow.userId).toBeNull();
  });

  test("rows add up per owner and stage, worst first; every owner of a shared item is credited", () => {
    const items = run({
      topics: [topic({ id: "a", updatedAt: ago(4) }), topic({ id: "b", updatedAt: ago(6) })],
      reels: [reel({ videoStatus: "in_qc", videoUploadedAt: ago(3) })],
    });
    const a = attributeDelays(items, "2026-10", NOW);
    const writing = a.rows.find((r) => r.ownerKey === "w1")!;
    expect(writing.items).toBe(2);
    expect(writing.waitingDays).toBe(10);
    expect(writing.overdueDays).toBe(4); // 1 + 3
    // both heads hold the QC item
    expect(a.rows.filter((r) => r.stage === "qc").map((r) => r.ownerKey).sort()).toEqual(["ch1", "eh1"]);
    // ...but the totals count the item once
    expect(a.totals.internalWaitingDays).toBe(4 + 6 + 3);
    for (let i = 1; i < a.rows.length; i++) {
      expect(a.rows[i - 1].overdueDays).toBeGreaterThanOrEqual(a.rows[i].overdueDays);
    }
  });

  test("a malformed month yields an empty attribution", () => {
    const items = run({ topics: [topic()] });
    expect(attributeDelays(items, "nope", NOW).rows).toHaveLength(0);
    expect(monthWindow("2026-13")).toBeNull();
    expect(monthWindow("2026-02")).toEqual({ from: Date.UTC(2026, 1, 1), to: Date.UTC(2026, 2, 1) });
  });
});

test.describe("who sees what", () => {
  const items = computeWaitingItems(
    {
      clients: [
        client({ id: "c1", topics: [topic({ id: "t1" })] }),
        client({ id: "c2", name: "Beta", topics: [topic({ id: "t2", scriptWriter: person("w2") })] }),
      ],
      projectManagers: [PM],
    },
    NOW,
  );

  test("directors and PMs see everything", () => {
    expect(itemsVisibleTo(items, { userId: "pm1", seesAll: true, managedClientIds: [] })).toHaveLength(2);
  });

  test("a team manager sees their teams' clients", () => {
    const seen = itemsVisibleTo(items, { userId: "m1", seesAll: false, managedClientIds: ["c2"] });
    expect(seen.map((i) => i.clientId)).toEqual(["c2"]);
  });

  test("everyone else sees only what they hold", () => {
    const seen = itemsVisibleTo(items, { userId: "w1", seesAll: false, managedClientIds: [] });
    expect(seen.map((i) => i.subjectId)).toEqual(["t1"]);
    expect(itemsVisibleTo(items, { userId: "nobody", seesAll: false, managedClientIds: [] })).toHaveLength(0);
    expect(itemsHeldBy(items, "w2").map((i) => i.subjectId)).toEqual(["t2"]);
  });
});

test.describe("resolveHeads", () => {
  const m = (userId: string, teamId: string, title: string) => ({ userId, name: userId, teamId, title });
  const rows = [
    m("a", "tA", "Content Head"),
    m("b", "tE", "Video Editing Head"),
    m("c", "tE", "Video Editor"),
    m("d", "tB", "Content Head"),
  ];

  test("prefers heads on the client's own team", () => {
    expect(resolveHeads(rows, "tA", "content_head").map((p) => p.id)).toEqual(["a"]);
  });

  test("falls back to organization-wide heads (editing heads sit on a shared team)", () => {
    expect(resolveHeads(rows, "tA", "editing_head").map((p) => p.id)).toEqual(["b"]);
    expect(resolveHeads(rows, null, "content_head").map((p) => p.id).sort()).toEqual(["a", "d"]);
  });

  test("a plain editor is not a head", () => {
    expect(resolveHeads([m("c", "tE", "Video Editor")], "tE", "editing_head")).toEqual([]);
  });
});

test.describe("planNotifications", () => {
  const plan = (over: Partial<PipelineClientInput>) =>
    planNotifications(run(over), NOW);

  test("nothing for ok and age-only due-soon items", () => {
    expect(plan({ topics: [topic({ updatedAt: ago(0.5) })] })).toEqual([]);
    expect(plan({ topics: [topic({ scriptStatus: "in_review", updatedAt: ago(1.5) })] })).toEqual([]);
  });

  test("an overdue item reminds its owner once, with a dedupe key in the link", () => {
    const planned = plan({ topics: [topic({ updatedAt: ago(4) })] });
    expect(planned).toHaveLength(1);
    expect(planned[0]).toMatchObject({
      userId: "w1",
      level: "reminder",
      dedupeKey: "reminder.script_writing.t1",
      itemKey: "script_writing.t1",
      type: "TASK_ASSIGNED",
      link: "/my-work/topics/c1/t1?pk=reminder.script_writing.t1",
    });
    expect(planned[0].title).toContain("Overdue");
    expect(planned[0].message).toContain("Why sleep matters");
    expect(planned[0].message).toContain("Acme");
  });

  test("a badly overdue item also escalates to the head and the PMs", () => {
    const planned = plan({ topics: [topic({ updatedAt: ago(6) })] });
    const by = (level: string) => planned.filter((p) => p.level === level).map((p) => p.userId);
    expect(by("reminder")).toEqual(["w1"]);
    expect(by("escalation")).toEqual(["ch1", "pm1"]);
    expect(planned.find((p) => p.level === "escalation")!.title).toContain("Escalation");
  });

  test("approval stages are approval requests", () => {
    const planned = plan({ topics: [topic({ scriptStatus: "in_review", updatedAt: ago(3) })] });
    expect(planned[0].type).toBe("APPROVAL_REQUESTED");
  });

  test("when the client holds it the PMs are the ones chased", () => {
    const planned = plan({
      topics: [topic({ scriptStatus: "approved" })],
      feedback: [feedback({ sharedAt: ago(4) })],
    });
    expect(planned.map((p) => [p.userId, p.level])).toEqual([["pm1", "reminder"]]);
    expect(planned[0].message).toContain("waiting on the client");
  });

  test("a hard deadline inside 24h warns the owner; one further away does not", () => {
    const soon = plan({ topics: [topic({ updatedAt: ago(1), shoot: { date: ahead(3.5), status: "scheduled" } })] });
    expect(soon.map((p) => [p.userId, p.level])).toEqual([["w1", "due_soon"]]);
    const later = plan({ topics: [topic({ updatedAt: ago(1), shoot: { date: ahead(6), status: "scheduled" } })] });
    expect(later).toEqual([]);
  });

  test("an unfilled head seat or empty QC owner list falls back to the PMs", () => {
    const planned = plan({
      editingHeads: [],
      reels: [reel({ editor: null, updatedAt: ago(6) })],
    });
    expect(planned.map((p) => p.userId)).toEqual(["pm1"]);
  });

  test("planning is deterministic and never plans the same person+link twice", () => {
    const over = { topics: [topic({ updatedAt: ago(6) }), topic({ id: "t2", updatedAt: ago(5) })] };
    const a = plan(over);
    expect(plan(over)).toEqual(a);
    const ids = a.map((p) => sentKey(p.userId, p.link));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("dropAlreadySent removes what the person was already told, per level", () => {
    const planned = plan({ topics: [topic({ updatedAt: ago(6) })] });
    const reminder = planned.find((p) => p.level === "reminder")!;
    const sent = new Set([sentKey(reminder.userId, reminder.link)]);
    const fresh = dropAlreadySent(planned, sent);
    expect(fresh.some((p) => p.level === "reminder")).toBe(false);
    // the escalation has a different key, so it still goes out
    expect(fresh.filter((p) => p.level === "escalation")).toHaveLength(2);
    // another person with the same link is unaffected
    expect(dropAlreadySent(planned, new Set([sentKey("someone-else", reminder.link)]))).toHaveLength(planned.length);
  });

  test("dedupe helpers", () => {
    expect(dedupeKeyFor("escalation", "qc.r1")).toBe("escalation.qc.r1");
    expect(linkWithDedupe("/x", "k")).toBe("/x?pk=k");
    expect(linkWithDedupe("/x?a=1", "k")).toBe("/x?a=1&pk=k");
  });
});

// ---------------------------------------------------------------------------
// HTTP: auth gates only (need the app running; no database is reached)
// ---------------------------------------------------------------------------

test.describe("HTTP gates", () => {
  test("cron rejects a call without the secret", async ({ request }) => {
    const res = await request.post("/api/cron/pipeline");
    expect(res.status()).toBe(401);
  });

  test("cron rejects a wrong secret", async ({ request }) => {
    const res = await request.post("/api/cron/pipeline", { headers: { Authorization: "Bearer wrong" } });
    expect(res.status()).toBe(401);
  });

  test("delays API requires a session", async ({ request }) => {
    const res = await request.get("/api/pipeline/delays");
    expect(res.status()).toBe(401);
  });
});
