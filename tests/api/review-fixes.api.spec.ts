/**
 * Pure checks for the fixes made after the code review: no server or database needed.
 */
import { test, expect } from "@playwright/test";
import { shootPromptThreshold, resolveMonthlyVideoTarget } from "../../src/lib/clients/monthly-target";
import { deadlineEnd } from "../../src/lib/pipeline/delays";
import { reelStage, buildTracker } from "../../src/lib/tracker/progress";

const DAY = 86_400_000;

test.describe("shoot prompt threshold follows the client's target", () => {
  test("never more than the target, never less than 1", () => {
    expect(shootPromptThreshold(6, 15)).toBe(6);
    expect(shootPromptThreshold(6, 5)).toBe(5);
    expect(shootPromptThreshold(6, 1)).toBe(1);
    expect(shootPromptThreshold(6, 100)).toBe(6);
  });

  test("an invalid target falls back to the default of 15", () => {
    expect(shootPromptThreshold(6, null)).toBe(6);
    expect(shootPromptThreshold(6, 0)).toBe(6);
    expect(shootPromptThreshold(6, 1.5)).toBe(6);
    expect(resolveMonthlyVideoTarget(101)).toBe(15);
  });

  test("the tracker and the posting cap agree on the target", () => {
    const base = { month: "2026-10", topics: [], reels: [], liveCount: 0, shootPromptThreshold: 6 };
    expect(buildTracker({ ...base, target: 20.7 }).target).toBe(15); // not a whole number -> default
    expect(buildTracker({ ...base, target: 500 }).target).toBe(15); // above the cap -> default
    expect(buildTracker({ ...base, target: 12 }).target).toBe(12);
  });
});

test.describe("date-only deadlines run to the end of the day in India time", () => {
  const midnightUtc = Date.UTC(2026, 9, 20); // 20 Oct 2026, date-only value

  test("a date-only deadline is not reached at 04:00 UTC on its due day", () => {
    const end = deadlineEnd(midnightUtc)!;
    expect(end).toBeGreaterThan(midnightUtc + 4 * 3600_000);
    // 23:59 IST on the due date is 18:29 UTC
    expect(end).toBe(midnightUtc + DAY - 5.5 * 3600_000);
  });

  test("a value with a real time of day is unchanged, and null stays null", () => {
    const withTime = midnightUtc + 9 * 3600_000;
    expect(deadlineEnd(withTime)).toBe(withTime);
    expect(deadlineEnd(null)).toBeNull();
  });
});

test.describe("a reel sent back for editing leaves the completed stage", () => {
  const completedDate = new Date("2026-10-10T10:00:00Z");

  test("stale completedDate does not hold an in_editing reel", () => {
    expect(reelStage({ id: "r1", clientTopicId: "t1", videoStatus: "in_editing", completedDate })).toBe("editing");
  });

  test("a completed reel still counts as completed", () => {
    expect(reelStage({ id: "r3", clientTopicId: "t1", videoStatus: "completed", completedDate })).toBe("completed");
  });
});

test.describe("topic statuses match the content dashboard stages", () => {
  test("every dashboard stage is a topic status with the same label", async () => {
    const { PRODUCTION_STATUSES, SCRIPT_STATUS_VALUES, TOPIC_STATUS_VALUES } = await import(
      "../../src/lib/client-topics/constants"
    );
    const { REEL_STAGES, REEL_STAGE_LABELS } = await import("../../src/lib/tracker/progress");
    expect(PRODUCTION_STATUSES.map((s) => s.value)).toEqual([...REEL_STAGES]);
    for (const s of PRODUCTION_STATUSES) expect(s.label).toBe(REEL_STAGE_LABELS[s.value]);
    for (const stage of REEL_STAGES) expect(TOPIC_STATUS_VALUES).toContain(stage);
  });

  test("a script status is never a production stage", async () => {
    const { SCRIPT_STATUS_VALUES } = await import("../../src/lib/client-topics/constants");
    expect(SCRIPT_STATUS_VALUES).not.toContain("posted");
    expect(SCRIPT_STATUS_VALUES).toContain("approved");
  });
});
