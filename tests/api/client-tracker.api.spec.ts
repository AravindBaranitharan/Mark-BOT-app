/**
 * Client Tracker: pure unit tests for the roll-up in src/lib/tracker/progress.ts and the
 * route access rules in src/lib/rbac/config.ts. No server or database needed.
 */
import { test, expect } from "@playwright/test";
import { UserRole } from "@prisma/client";
import {
  DEFAULT_MONTHLY_VIDEO_TARGET,
  buildTracker,
  reelStage,
  type TrackerInput,
  type TrackerReelInput,
  type TrackerTopicInput,
} from "../../src/lib/tracker/progress";
import { MONTH_REGEX } from "../../src/lib/client-topics/constants";
import { canAccessRoute } from "../../src/lib/rbac/config";

const topic = (id: string, over: Partial<TrackerTopicInput> = {}): TrackerTopicInput => ({
  id,
  name: `Topic ${id}`,
  status: "draft",
  scriptStatus: "draft",
  hasScript: false,
  ...over,
});

const reel = (id: string, over: Partial<TrackerReelInput> = {}): TrackerReelInput => ({
  id,
  clientTopicId: "t1",
  videoStatus: "not_started",
  ...over,
});

const review = (fn: string, decision: string, reviewerId: string, at: string) => ({
  id: `${fn}-${at}`,
  reviewerId,
  reviewerFunction: fn,
  decision,
  createdAt: at,
});

const passedReviews = [
  review("editing_head", "approved", "u1", "2026-10-02T10:00:00Z"),
  review("content_head", "approved", "u2", "2026-10-02T11:00:00Z"),
];

const base = (over: Partial<TrackerInput> = {}): TrackerInput => ({
  month: "2026-10",
  target: 15,
  topics: [],
  reels: [],
  liveCount: 0,
  shootPromptThreshold: 6,
  shootPromptSentAt: null,
  ...over,
});

test.describe("reelStage", () => {
  test("walks up the pipeline by status", () => {
    expect(reelStage(reel("a", { videoStatus: null }))).toBe("shot");
    expect(reelStage(reel("a", { videoStatus: "not_started" }))).toBe("shot");
    expect(reelStage(reel("a", { videoStatus: "in_editing" }))).toBe("editing");
    expect(reelStage(reel("a", { videoStatus: "in_qc" }))).toBe("qc_pending");
    expect(reelStage(reel("a", { videoStatus: "completed" }))).toBe("completed");
    expect(reelStage(reel("a", { videoStatus: "delivered" }))).toBe("delivered");
    expect(reelStage(reel("a", { videoStatus: "posted" }))).toBe("posted");
  });

  test("two different heads approving means QC passed", () => {
    expect(reelStage(reel("a", { videoStatus: "in_qc", qcReviews: passedReviews }))).toBe("qc_passed");
  });

  test("one head alone, or one person holding both titles, is still pending", () => {
    const one = [passedReviews[0]];
    expect(reelStage(reel("a", { videoStatus: "in_qc", qcReviews: one }))).toBe("qc_pending");
    const same = [
      review("editing_head", "approved", "u1", "2026-10-02T10:00:00Z"),
      review("content_head", "approved", "u1", "2026-10-02T11:00:00Z"),
    ];
    expect(reelStage(reel("a", { videoStatus: "in_qc", qcReviews: same }))).toBe("qc_pending");
  });

  test("changes requested keeps the reel at QC pending even while being re-edited", () => {
    const sentBack = [review("content_head", "changes_requested", "u2", "2026-10-02T10:00:00Z")];
    expect(reelStage(reel("a", { videoStatus: "in_editing", qcReviews: sentBack }))).toBe("qc_pending");
  });

  test("approvals of an older video cut are ignored", () => {
    const stage = reelStage(
      reel("a", {
        videoStatus: "in_editing",
        qcReviews: passedReviews,
        videoUploadedAt: "2026-10-05T00:00:00Z",
      }),
    );
    expect(stage).toBe("editing");
  });

  test("dates count as completed / delivered when the status was never set", () => {
    expect(reelStage(reel("a", { completedDate: "2026-10-03T00:00:00Z" }))).toBe("completed");
    expect(reelStage(reel("a", { deliveredDate: new Date("2026-10-04T00:00:00Z") }))).toBe("delivered");
  });
});

test.describe("buildTracker", () => {
  test("empty month uses the target and shows nothing remaining beyond it", () => {
    const t = buildTracker(base());
    expect(t.target).toBe(15);
    expect(t.live).toBe(0);
    expect(t.remaining).toBe(15);
    expect(t.percentLive).toBe(0);
    expect(t.reels.total).toBe(0);
    expect(t.topicRows).toEqual([]);
    expect(t.shootPrompt).toEqual({ threshold: 6, reached: false, sent: false, sentAt: null });
  });

  test("falls back to the default target when it is missing or invalid", () => {
    expect(buildTracker(base({ target: null })).target).toBe(DEFAULT_MONTHLY_VIDEO_TARGET);
    expect(buildTracker(base({ target: 0 })).target).toBe(DEFAULT_MONTHLY_VIDEO_TARGET);
    expect(buildTracker(base({ target: 20 })).target).toBe(20);
  });

  test("live, remaining and percent", () => {
    const t = buildTracker(base({ target: 15, liveCount: 6 }));
    expect(t.live).toBe(6);
    expect(t.remaining).toBe(9);
    expect(t.percentLive).toBe(40);
  });

  test("remaining never goes below zero and the percent is capped", () => {
    const t = buildTracker(base({ target: 10, liveCount: 12 }));
    expect(t.remaining).toBe(0);
    expect(t.percentLive).toBe(100);
  });

  test("shoot prompt: reached at the threshold, sent once the marker is set", () => {
    expect(buildTracker(base({ liveCount: 5 })).shootPrompt.reached).toBe(false);
    expect(buildTracker(base({ liveCount: 6 })).shootPrompt.reached).toBe(true);
    const sent = buildTracker(base({ liveCount: 7, shootPromptSentAt: new Date("2026-10-10T08:00:00Z") }));
    expect(sent.shootPrompt.sent).toBe(true);
    expect(sent.shootPrompt.sentAt).toBe("2026-10-10T08:00:00.000Z");
  });

  test("counts topics by status and script progress", () => {
    const t = buildTracker(
      base({
        topics: [
          topic("t1", { status: "approved", scriptStatus: "approved", hasScript: true }),
          topic("t2", { status: "in_review", scriptStatus: "in_review", hasScript: true }),
          topic("t3"),
        ],
      }),
    );
    expect(t.topics.total).toBe(3);
    expect(t.topics.byStatus).toEqual({ approved: 1, in_review: 1, draft: 1 });
    expect(t.topics.byScriptStatus).toEqual({ approved: 1, in_review: 1, draft: 1 });
    expect(t.topics.scripted).toBe(2);
    expect(t.topics.scriptApproved).toBe(1);
    expect(t.topics.approved).toBe(1);
  });

  test("funnel: current is exclusive, reached is cumulative", () => {
    const t = buildTracker(
      base({
        topics: [topic("t1")],
        reels: [
          reel("r1", { videoStatus: "not_started" }),
          reel("r2", { videoStatus: "in_editing" }),
          reel("r3", { videoStatus: "in_qc" }),
          reel("r4", { videoStatus: "in_qc", qcReviews: passedReviews }),
          reel("r5", { videoStatus: "completed" }),
          reel("r6", { videoStatus: "delivered" }),
          reel("r7", { videoStatus: "posted" }),
        ],
      }),
    );
    expect(t.reels.total).toBe(7);
    expect(t.reels.current).toEqual({
      shot: 1,
      editing: 1,
      qc_pending: 1,
      qc_passed: 1,
      completed: 1,
      delivered: 1,
      posted: 1,
    });
    expect(t.reels.reached).toEqual({
      shot: 7,
      editing: 6,
      qc_pending: 5,
      qc_passed: 4,
      completed: 3,
      delivered: 2,
      posted: 1,
    });
    expect(t.reels.qcPending).toBe(1);
    expect(t.reels.qcPassed).toBe(1);
    expect(t.reels.inEditing).toBe(1);
    expect(t.reels.posted).toBe(1);
  });

  test("topic rows: reel count, furthest stage, editors", () => {
    const t = buildTracker(
      base({
        topics: [topic("t1", { name: "Skin care" }), topic("t2"), topic("t3")],
        reels: [
          reel("r1", { clientTopicId: "t1", videoStatus: "in_editing", editorName: "Asha" }),
          reel("r2", { clientTopicId: "t1", videoStatus: "posted", editorName: "Ravi" }),
          reel("r3", { clientTopicId: "t1", videoStatus: "in_editing", editorName: " Asha " }),
          reel("r4", { clientTopicId: "t2", videoStatus: "not_started", editorName: null }),
          reel("orphan", { clientTopicId: null, videoStatus: "posted" }),
        ],
      }),
    );
    const [one, two, three] = t.topicRows;
    expect(one).toMatchObject({
      name: "Skin care",
      reelCount: 3,
      furthestStage: "posted",
      editorName: "Asha, Ravi",
    });
    expect(two).toMatchObject({ reelCount: 1, furthestStage: "shot", editorName: null });
    expect(three).toMatchObject({ reelCount: 0, furthestStage: null, editorName: null });
    // A reel without a topic still counts in the funnel
    expect(t.reels.total).toBe(5);
  });
});

test.describe("tracker route access", () => {
  test("month validation matches the topics API", () => {
    expect(MONTH_REGEX.test("2026-10")).toBe(true);
    expect(MONTH_REGEX.test("2026-13")).toBe(false);
    expect(MONTH_REGEX.test("2026-1")).toBe(false);
    expect(MONTH_REGEX.test("")).toBe(false);
  });

  test("reachable by the same roles that reach /clients/[id]", () => {
    for (const role of Object.values(UserRole)) {
      expect(canAccessRoute(role, "/clients/abc/tracker")).toBe(canAccessRoute(role, "/clients/abc"));
    }
    expect(canAccessRoute(UserRole.DIRECTOR, "/clients/abc/tracker")).toBe(true);
    expect(canAccessRoute(UserRole.PROJECT_MANAGER, "/clients/abc/tracker")).toBe(true);
  });

  test("the client portal role cannot open it", () => {
    expect(canAccessRoute(UserRole.CLIENT, "/clients/abc/tracker")).toBe(false);
    expect(canAccessRoute(UserRole.UNASSIGNED, "/clients/abc/tracker")).toBe(false);
  });
});
