/**
 * Pure checks: a topic's status follows its reels. No server or database needed.
 */
import { test, expect } from "@playwright/test";
import { topicStatusFromReels, type TopicSyncReel } from "../../src/lib/client-topics/status-sync";
import { buildClientRow } from "../../src/lib/content-dashboard/clients";
import { buildTracker } from "../../src/lib/tracker/progress";

const reel = (over: Partial<TopicSyncReel> = {}): TopicSyncReel => ({
  id: Math.random().toString(36).slice(2),
  clientTopicId: "t1",
  videoStatus: "not_started",
  ...over,
});

test.describe("topicStatusFromReels", () => {
  test("follows the furthest reel", () => {
    expect(topicStatusFromReels("approved", [reel({ videoStatus: "in_editing" })])).toBe("editing");
    expect(
      topicStatusFromReels("editing", [reel({ videoStatus: "in_editing" }), reel({ videoStatus: "completed" })]),
    ).toBe("completed");
    expect(topicStatusFromReels("completed", [reel({ videoStatus: "posted" })])).toBe("posted");
    expect(topicStatusFromReels("approved", [reel({ videoStatus: "in_qc" })])).toBe("qc_pending");
  });

  test("goes back when a reel is sent back for editing", () => {
    expect(topicStatusFromReels("completed", [reel({ videoStatus: "in_editing", completedDate: "2026-10-01" })])).toBe(
      "editing",
    );
  });

  test("returns null when nothing changes", () => {
    expect(topicStatusFromReels("posted", [reel({ videoStatus: "posted" })])).toBeNull();
  });

  test("rejected and on-hold topics are left alone", () => {
    expect(topicStatusFromReels("rejected", [reel({ videoStatus: "posted" })])).toBeNull();
    expect(topicStatusFromReels("on_hold", [reel({ videoStatus: "completed" })])).toBeNull();
  });

  test("a topic without reels, or with only planned reels, keeps its status", () => {
    expect(topicStatusFromReels("approved", [])).toBeNull();
    expect(topicStatusFromReels("approved", [reel()])).toBeNull();
  });

  test("a planned reel counts as shot once there is footage or the shoot is done", () => {
    expect(topicStatusFromReels("approved", [reel({ hasVideo: true })])).toBe("shot");
    expect(topicStatusFromReels("approved", [reel({ shootCompleted: true })])).toBe("shot");
  });
});

test.describe("the dashboard and tracker reflect topic statuses", () => {
  test("a client row carries the month's topic status counts", () => {
    const row = buildClientRow({
      month: "2026-10",
      pace: { dayOfMonth: 10, daysInMonth: 31 },
      client: { id: "c1", name: "A", teamId: null, teamName: null, monthlyVideoTarget: 15 },
      reels: [],
      liveCount: 0,
      topicStatusCounts: { posted: 2, editing: 1 },
    });
    expect(row.topics).toEqual({ total: 3, byStatus: { posted: 2, editing: 1 } });
    expect(buildClientRow({ ...{ month: "2026-10", pace: { dayOfMonth: 1, daysInMonth: 31 }, client: { id: "c", name: "B", teamId: null, teamName: null, monthlyVideoTarget: 15 }, reels: [], liveCount: 0 } }).topics.total).toBe(0);
  });

  test("topics in a production stage still count as approved in the tracker", () => {
    const topic = (id: string, status: string) => ({ id, name: id, status, scriptStatus: "approved", hasScript: true });
    const t = buildTracker({
      month: "2026-10",
      target: 15,
      topics: [topic("a", "approved"), topic("b", "posted"), topic("c", "draft"), topic("d", "rejected")],
      reels: [],
      liveCount: 0,
      shootPromptThreshold: 6,
    });
    expect(t.topics.approved).toBe(2);
  });
});
