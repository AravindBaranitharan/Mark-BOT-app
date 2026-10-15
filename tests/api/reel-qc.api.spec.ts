/**
 * Reel QC status and stage gate (pure unit tests: no server, no DB).
 */
import { test, expect } from "@playwright/test";
import { computeQcStatus, reviewsSince } from "../../src/lib/qc/status";
import {
  findQcGateBlocks,
  isQcGatedStatus,
  needsQcPass,
} from "../../src/lib/qc/gate";

const at = (minutes: number) => new Date(Date.UTC(2026, 9, 1, 10, minutes));
let n = 0;
const review = (
  reviewerFunction: string,
  decision: string,
  minutes: number,
  reelId = "r1",
) => ({ id: `id${++n}`, reelId, reviewerFunction, decision, createdAt: at(minutes) });

test.describe("computeQcStatus", () => {
  test("is pending with no reviews", () => {
    const { status, latest } = computeQcStatus([]);
    expect(status).toBe("pending");
    expect(latest.editing_head).toBeNull();
    expect(latest.content_head).toBeNull();
  });

  test("is pending when only one head has approved", () => {
    expect(computeQcStatus([review("editing_head", "approved", 1)]).status).toBe("pending");
  });

  test("passes when both heads approved", () => {
    const rows = [review("editing_head", "approved", 1), review("content_head", "approved", 2)];
    expect(computeQcStatus(rows).status).toBe("passed");
  });

  test("any latest changes_requested wins, even if the other head has not decided", () => {
    expect(computeQcStatus([review("content_head", "changes_requested", 1)]).status).toBe(
      "changes_requested",
    );
    const rows = [review("editing_head", "approved", 1), review("content_head", "changes_requested", 2)];
    expect(computeQcStatus(rows).status).toBe("changes_requested");
  });

  test("only the newest decision per function counts, in any input order", () => {
    const rows = [
      review("editing_head", "approved", 5),
      review("editing_head", "changes_requested", 1),
      review("content_head", "approved", 3),
    ];
    expect(computeQcStatus(rows).status).toBe("passed");
    expect(computeQcStatus([...rows].reverse()).status).toBe("passed");

    const reopened = [...rows, review("content_head", "changes_requested", 9)];
    const { status, latest } = computeQcStatus(reopened);
    expect(status).toBe("changes_requested");
    expect(latest.content_head?.decision).toBe("changes_requested");
  });

  test("accepts ISO strings and ignores unknown functions or decisions", () => {
    const rows = [
      { reviewerFunction: "editing_head", decision: "approved", createdAt: at(1).toISOString() },
      { reviewerFunction: "content_head", decision: "approved", createdAt: at(2).toISOString() },
      { reviewerFunction: "director", decision: "changes_requested", createdAt: at(3).toISOString() },
      { reviewerFunction: "editing_head", decision: "maybe", createdAt: at(4).toISOString() },
    ];
    expect(computeQcStatus(rows).status).toBe("passed");
  });
});

test.describe("QC stage gate", () => {
  test("only finished states are gated", () => {
    for (const s of ["completed", "posted", "delivered", "Completed"]) {
      expect(isQcGatedStatus(s)).toBe(true);
    }
    for (const s of ["not_started", "in_editing", "in_qc", "stashed", "", null, undefined]) {
      expect(isQcGatedStatus(s)).toBe(false);
    }
  });

  test("legacy reels (no clientTopicId) are never gated", () => {
    expect(
      needsQcPass({ reelId: "r1", clientTopicId: null, currentStatus: "in_qc", nextStatus: "completed" }),
    ).toBe(false);
    expect(
      findQcGateBlocks(
        [{ reelId: "r1", clientTopicId: undefined, currentStatus: "in_qc", nextStatus: "posted" }],
        [],
      ),
    ).toEqual([]);
  });

  test("topic reels are gated only on a real move to a finished state", () => {
    const base = { reelId: "r1", clientTopicId: "t1" };
    expect(needsQcPass({ ...base, currentStatus: "in_qc", nextStatus: "completed" })).toBe(true);
    expect(needsQcPass({ ...base, currentStatus: "in_qc", nextStatus: "posted" })).toBe(true);
    expect(needsQcPass({ ...base, currentStatus: "in_qc", nextStatus: undefined })).toBe(false);
    expect(needsQcPass({ ...base, currentStatus: "in_qc", nextStatus: "in_editing" })).toBe(false);
    expect(needsQcPass({ ...base, currentStatus: "completed", nextStatus: "completed" })).toBe(false);
  });

  test("blocks until both heads approve", () => {
    const input = { reelId: "r1", clientTopicId: "t1", currentStatus: "in_qc", nextStatus: "completed" };
    expect(findQcGateBlocks([input], [])).toEqual(["r1"]);
    expect(findQcGateBlocks([input], [review("editing_head", "approved", 1)])).toEqual(["r1"]);
    const both = [review("editing_head", "approved", 1), review("content_head", "approved", 2)];
    expect(findQcGateBlocks([input], both)).toEqual([]);
    expect(
      findQcGateBlocks([input], [...both, review("editing_head", "changes_requested", 3)]),
    ).toEqual(["r1"]);
  });

  test("reviews of other reels do not count", () => {
    const input = { reelId: "r1", clientTopicId: "t1", currentStatus: "in_qc", nextStatus: "posted" };
    const others = [
      review("editing_head", "approved", 1, "r2"),
      review("content_head", "approved", 2, "r2"),
    ];
    expect(findQcGateBlocks([input], others)).toEqual(["r1"]);
  });
});

test.describe("QC sign-off rules", () => {
  const by = (reviewerId: string, fn: string, decision: string, minutes: number) => ({
    ...review(fn, decision, minutes),
    reviewerId,
  });

  test("two approvals from the same person do not pass QC", () => {
    const { status } = computeQcStatus([
      by("u1", "editing_head", "approved", 1),
      by("u1", "content_head", "approved", 2),
    ]);
    expect(status).toBe("pending");
  });

  test("two approvals from different people pass QC", () => {
    const { status } = computeQcStatus([
      by("u1", "editing_head", "approved", 1),
      by("u2", "content_head", "approved", 2),
    ]);
    expect(status).toBe("passed");
  });

  test("approvals given before the video was replaced no longer count", () => {
    const all = [by("u1", "editing_head", "approved", 1), by("u2", "content_head", "approved", 2)];
    expect(computeQcStatus(reviewsSince(all, at(5))).status).toBe("pending");
    expect(computeQcStatus(reviewsSince(all, at(1))).status).toBe("passed");
    expect(reviewsSince(all, null)).toHaveLength(2);
  });
});
