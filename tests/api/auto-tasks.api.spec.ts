/**
 * Auto-created video edit tasks on the Tasks board.
 *
 * Pure logic tests (no server, no database):
 *   - src/lib/board/auto-task-rules.ts
 *   - src/lib/board/weeks.ts (the week a new task lands in)
 *
 * The final describe block documents the DB-backed behaviour of
 * ensureEditTaskForReel. It is skipped unless AUTO_TASKS_DB_TESTS=1 and needs a
 * database with a reel; do not point it at production.
 */
import { test, expect } from "@playwright/test";
import {
  editAutoKey,
  editTaskTitle,
  isReelEditingFinished,
  pickTodoColumn,
} from "../../src/lib/board/auto-task-rules";
import { weekKey, weekStartOf } from "../../src/lib/board/weeks";

test.describe("editAutoKey", () => {
  test("is stable and namespaced by reel", () => {
    expect(editAutoKey("abc123")).toBe("edit:abc123");
    expect(editAutoKey("abc123")).toBe(editAutoKey("abc123"));
    expect(editAutoKey("a")).not.toBe(editAutoKey("b"));
  });
});

test.describe("editTaskTitle", () => {
  test("uses the client topic first, then the topic, then the reel title", () => {
    expect(
      editTaskTitle({
        clientTopicName: "Diwali offers",
        topicName: "Other",
        reelTitle: "raw",
        clientName: "Acme",
      }),
    ).toBe("Edit: Diwali offers — Acme");
    expect(
      editTaskTitle({ topicName: "Store tour", reelTitle: "raw", clientName: "Acme" }),
    ).toBe("Edit: Store tour — Acme");
    expect(editTaskTitle({ reelTitle: "Founder story", clientName: "Acme" })).toBe(
      "Edit: Founder story — Acme",
    );
  });

  test("falls back when nothing names the reel and collapses whitespace", () => {
    expect(editTaskTitle({ clientName: "Acme" })).toBe(
      "Edit: Untitled reel — Acme",
    );
    expect(
      editTaskTitle({ reelTitle: "  Two\n  lines  ", clientName: "  Acme  Co " }),
    ).toBe("Edit: Two lines — Acme Co");
    expect(editTaskTitle({ reelTitle: "   ", clientName: "Acme" })).toBe(
      "Edit: Untitled reel — Acme",
    );
  });

  test("keeps very long topics under 200 characters and keeps the client name", () => {
    const title = editTaskTitle({ reelTitle: "x".repeat(500), clientName: "Acme" });
    expect(title.length).toBeLessThanOrEqual(200);
    expect(title.endsWith(" — Acme")).toBe(true);
    expect(title.startsWith("Edit: ")).toBe(true);
  });
});

test.describe("isReelEditingFinished", () => {
  test("is true once editing is over: in QC, stashed, completed, delivered or posted", () => {
    for (const videoStatus of [
      "in_qc",
      "stashed",
      "completed",
      "delivered",
      "Posted",
      "Planned Posted",
    ]) {
      expect(isReelEditingFinished({ videoStatus })).toBe(true);
    }
  });

  test("is false while the reel still needs editing", () => {
    expect(isReelEditingFinished({ videoStatus: "not_started" })).toBe(false);
    expect(isReelEditingFinished({ videoStatus: "in_editing" })).toBe(false);
    expect(isReelEditingFinished({ videoStatus: "editing" })).toBe(false);
    expect(isReelEditingFinished({ videoStatus: null })).toBe(false);
    expect(isReelEditingFinished({})).toBe(false);
  });
});

test.describe("pickTodoColumn", () => {
  test("prefers the lane named To Do, else the first open lane", () => {
    expect(
      pickTodoColumn([{ name: "Backlog" }, { name: "To Do" }, { name: "Doing" }]),
    ).toEqual({ name: "To Do" });
    expect(pickTodoColumn([{ name: "todo" }, { name: "Doing" }])).toEqual({
      name: "todo",
    });
    expect(pickTodoColumn([{ name: "Backlog" }, { name: "Doing" }])).toEqual({
      name: "Backlog",
    });
    expect(pickTodoColumn([])).toBeNull();
  });
});

test.describe("the week a new task lands in (Monday, India time)", () => {
  test("a Sunday evening UTC is already Monday morning in India", () => {
    // 2026-10-18 is a Sunday; 20:00 UTC is 01:30 IST on Monday the 19th
    expect(weekKey(weekStartOf(new Date("2026-10-18T20:00:00.000Z")))).toBe(
      "2026-10-19",
    );
    // Earlier that Sunday it is still the previous week
    expect(weekKey(weekStartOf(new Date("2026-10-18T10:00:00.000Z")))).toBe(
      "2026-10-12",
    );
  });

  test("midweek maps to that week's Monday", () => {
    expect(weekKey(weekStartOf(new Date("2026-10-21T09:00:00.000Z")))).toBe(
      "2026-10-19",
    );
  });
});

// Written but not run by default: needs a database seeded with a reel.
test.describe("ensureEditTaskForReel (database)", () => {
  test.skip(
    process.env.AUTO_TASKS_DB_TESTS !== "1" || !process.env.AUTO_TASKS_REEL_ID,
    "set AUTO_TASKS_DB_TESTS=1 and AUTO_TASKS_REEL_ID against a NON-production database",
  );

  test("creates one task, then is idempotent", async () => {
    const { ensureEditTaskForReel } = await import("../../src/lib/board/auto-tasks");
    const { prismaUnscoped } = await import("../../src/lib/db");
    const reelId = process.env.AUTO_TASKS_REEL_ID as string;

    const first = await ensureEditTaskForReel(reelId);
    expect(first.taskId).toBeTruthy();
    const second = await ensureEditTaskForReel(reelId);
    expect(second.created).toBe(false);
    expect(second.taskId).toBe(first.taskId);

    const count = await prismaUnscoped.boardTask.count({
      where: { autoKey: editAutoKey(reelId) },
    });
    expect(count).toBe(1);

    const task = await prismaUnscoped.boardTask.findFirst({
      where: { autoKey: editAutoKey(reelId) },
      include: { reels: { select: { id: true } }, column: true },
    });
    expect(task?.reels.map((r) => r.id)).toContain(reelId);
    expect(task?.column.isDone).toBe(false);
    expect(task?.title.startsWith("Edit: ")).toBe(true);
    expect(weekKey(task!.weekStart)).toBe(weekKey(weekStartOf(new Date())));
  });

  test("a missing reel returns a reason instead of throwing", async () => {
    const { ensureEditTaskForReel } = await import("../../src/lib/board/auto-tasks");
    const result = await ensureEditTaskForReel("does-not-exist");
    expect(result).toEqual({ created: false, reason: "reel_not_found" });
  });
});
