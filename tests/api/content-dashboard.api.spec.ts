/**
 * PM / team-head content dashboard: cross-client progress, clients below pace and the
 * editor workload table.
 *
 * Pure logic tests (no server, no database): src/lib/content-dashboard/*. The final describe
 * block calls GET /api/content-dashboard against a running app; it is skipped unless
 * CONTENT_DASHBOARD_API_TESTS=1 (it needs a signed-in Director/PM/team manager session, and
 * must not be pointed at production).
 */
import { test, expect } from "@playwright/test";
import {
  buildClientRow,
  buildEditorWorkload,
  clientsBelowPace,
  dashboardScopeForRole,
  expectedLive,
  istMonthKey,
  monthPace,
  sortClientRows,
} from "../../src/lib/content-dashboard";
import { canAccessRoute } from "../../src/lib/rbac/config";

// 2026-10-15 12:00 India time
const OCT_15 = new Date("2026-10-15T06:30:00.000Z");

test.describe("monthPace", () => {
  test("current month counts days elapsed in India time", () => {
    expect(monthPace("2026-10", OCT_15)).toEqual({
      month: "2026-10",
      dayOfMonth: 15,
      daysInMonth: 31,
      state: "current",
    });
  });

  test("India date wins over the UTC date near midnight", () => {
    // 23:00 UTC on Oct 31 is already Nov 1 in India
    const lateOct31 = new Date("2026-10-31T23:00:00.000Z");
    expect(istMonthKey(lateOct31)).toBe("2026-11");
    expect(monthPace("2026-11", lateOct31).dayOfMonth).toBe(1);
  });

  test("past months are fully elapsed, future months have not started", () => {
    expect(monthPace("2026-09", OCT_15)).toMatchObject({ dayOfMonth: 30, daysInMonth: 30, state: "past" });
    expect(monthPace("2026-12", OCT_15)).toMatchObject({ dayOfMonth: 0, daysInMonth: 31, state: "future" });
    expect(monthPace("2027-02", OCT_15).daysInMonth).toBe(28);
    expect(monthPace("2028-02", new Date("2028-02-10T00:00:00.000Z")).daysInMonth).toBe(29);
  });
});

test.describe("expectedLive", () => {
  test("spreads the target evenly and rounds down", () => {
    expect(expectedLive(15, { dayOfMonth: 0, daysInMonth: 30 })).toBe(0);
    expect(expectedLive(15, { dayOfMonth: 1, daysInMonth: 30 })).toBe(0);
    expect(expectedLive(15, { dayOfMonth: 15, daysInMonth: 30 })).toBe(7);
    expect(expectedLive(15, { dayOfMonth: 30, daysInMonth: 30 })).toBe(15);
    expect(expectedLive(30, { dayOfMonth: 10, daysInMonth: 30 })).toBe(10);
  });

  test("clamps and ignores a bad target", () => {
    expect(expectedLive(15, { dayOfMonth: 99, daysInMonth: 30 })).toBe(15);
    expect(expectedLive(15, { dayOfMonth: -3, daysInMonth: 30 })).toBe(0);
    expect(expectedLive(0, { dayOfMonth: 15, daysInMonth: 30 })).toBe(0);
    expect(expectedLive(Number.NaN, { dayOfMonth: 15, daysInMonth: 30 })).toBe(0);
  });
});

const client = (id: string, target: number | null = 10, teamName: string | null = "Alpha") => ({
  id,
  name: `Client ${id}`,
  teamId: teamName ? "team1" : null,
  teamName,
  monthlyVideoTarget: target,
});

test.describe("buildClientRow", () => {
  const pace = monthPace("2026-10", OCT_15); // day 15 of 31

  test("reuses the tracker maths: target, live and stage counts", () => {
    const row = buildClientRow({
      month: "2026-10",
      pace,
      client: client("a", 10),
      liveCount: 3,
      reels: [
        { id: "r1", clientTopicId: "t1", videoStatus: "posted" },
        { id: "r2", clientTopicId: "t2", videoStatus: "in_editing" },
        { id: "r3", clientTopicId: "t3", videoStatus: "not_started" },
        { id: "r4", clientTopicId: "t4", videoStatus: "completed" },
      ],
    });
    expect(row).toMatchObject({ clientId: "a", target: 10, live: 3, remaining: 7, percentLive: 30 });
    expect(row.reelTotal).toBe(4);
    expect(row.stages).toMatchObject({ posted: 1, editing: 1, shot: 1, completed: 1 });
  });

  test("below pace when live is under the even-pace expectation", () => {
    // day 15 of 31, target 10 -> expected 4
    const behind = buildClientRow({ month: "2026-10", pace, client: client("a", 10), liveCount: 2, reels: [] });
    expect(behind).toMatchObject({ expected: 4, belowPace: true, shortfall: 2 });
    const exact = buildClientRow({ month: "2026-10", pace, client: client("b", 10), liveCount: 4, reels: [] });
    expect(exact).toMatchObject({ belowPace: false, shortfall: 0 });
    const ahead = buildClientRow({ month: "2026-10", pace, client: client("c", 10), liveCount: 9, reels: [] });
    expect(ahead.belowPace).toBe(false);
  });

  test("a missing target falls back to the default of 15", () => {
    const row = buildClientRow({ month: "2026-10", pace, client: client("a", null), liveCount: 0, reels: [] });
    expect(row.target).toBe(15);
    expect(row.expected).toBe(7);
  });

  test("a future month is never behind", () => {
    const future = monthPace("2026-12", OCT_15);
    const row = buildClientRow({ month: "2026-12", pace: future, client: client("a", 10), liveCount: 0, reels: [] });
    expect(row.belowPace).toBe(false);
  });

  test("a past month that missed its target is behind by the shortfall", () => {
    const past = monthPace("2026-09", OCT_15);
    const row = buildClientRow({ month: "2026-09", pace: past, client: client("a", 10), liveCount: 6, reels: [] });
    expect(row).toMatchObject({ expected: 10, belowPace: true, shortfall: 4 });
  });
});

test.describe("clientsBelowPace and sortClientRows", () => {
  const pace = monthPace("2026-10", OCT_15);
  const rows = [
    buildClientRow({ month: "2026-10", pace, client: client("ok", 10), liveCount: 5, reels: [] }),
    buildClientRow({ month: "2026-10", pace, client: client("slight", 10), liveCount: 3, reels: [] }),
    buildClientRow({ month: "2026-10", pace, client: client("worst", 10), liveCount: 0, reels: [] }),
  ];

  test("lists only clients behind, furthest behind first", () => {
    expect(clientsBelowPace(rows).map((r) => r.clientId)).toEqual(["worst", "slight"]);
  });

  test("orders the main table worst first and does not mutate its input", () => {
    const before = rows.map((r) => r.clientId);
    expect(sortClientRows(rows).map((r) => r.clientId)).toEqual(["worst", "slight", "ok"]);
    expect(rows.map((r) => r.clientId)).toEqual(before);
  });
});

test.describe("buildEditorWorkload", () => {
  // Thursday 2026-10-15, India time; the week is Mon 12 to Sun 18
  const now = OCT_15;
  const editors = [
    { id: "e1", name: "Asha" },
    { id: "e2", name: "Bala" },
    { id: "e3", name: "Chitra" },
  ];

  test("counts unfinished reels per editor and unassigned ones separately", () => {
    const result = buildEditorWorkload({
      editors,
      now,
      tasks: [],
      reels: [
        { id: "r1", videoEditorId: "e1", videoStatus: "in_editing", createdAt: "2026-10-01T00:00:00Z", clientId: "c1" },
        { id: "r2", videoEditorId: "e1", videoStatus: "in_qc", createdAt: "2026-10-05T00:00:00Z", clientId: "c1" },
        { id: "r3", videoEditorId: "e1", videoStatus: "not_started", createdAt: "2026-10-06T00:00:00Z", clientId: "c1" },
        { id: "r4", videoEditorId: "e1", videoStatus: "completed", createdAt: "2026-09-01T00:00:00Z", clientId: "c1" },
        { id: "r5", videoEditorId: "e1", videoStatus: "posted", createdAt: "2026-09-01T00:00:00Z", clientId: "c1" },
        { id: "r6", videoEditorId: "e2", videoStatus: "in_editing", createdAt: "2026-10-10T00:00:00Z", clientId: "c2" },
        { id: "r7", videoEditorId: null, videoStatus: "in_editing", createdAt: "2026-10-10T00:00:00Z", clientId: "c2" },
        { id: "r8", videoEditorId: null, videoStatus: "posted", createdAt: "2026-10-10T00:00:00Z", clientId: "c2" },
      ],
    });
    const asha = result.editors.find((e) => e.editorId === "e1")!;
    expect(asha.reelsOpen).toBe(3);
    expect(asha.reelsByStatus).toEqual({ not_started: 1, in_editing: 1, in_qc: 1 });
    expect(result.editors.find((e) => e.editorId === "e2")!.reelsOpen).toBe(1);
    expect(result.editors.find((e) => e.editorId === "e3")!.reelsOpen).toBe(0);
    expect(result.unassignedReels).toBe(1);
  });

  test("counts open tasks, edit tasks, due this week and overdue (India time)", () => {
    const result = buildEditorWorkload({
      editors,
      now,
      reels: [],
      tasks: [
        { id: "t1", assigneeId: "e1", autoKey: "edit:r1", dueDate: "2026-10-14T00:00:00Z", createdAt: "2026-10-01T00:00:00Z" }, // overdue
        { id: "t2", assigneeId: "e1", autoKey: null, dueDate: "2026-10-15T00:00:00Z", createdAt: "2026-10-02T00:00:00Z" }, // today: due this week
        { id: "t3", assigneeId: "e1", autoKey: null, dueDate: "2026-10-18T00:00:00Z", createdAt: "2026-10-03T00:00:00Z" }, // Sunday: due this week
        { id: "t4", assigneeId: "e1", autoKey: null, dueDate: "2026-10-19T00:00:00Z", createdAt: "2026-10-03T00:00:00Z" }, // next Monday
        { id: "t5", assigneeId: "e1", autoKey: null, dueDate: null, createdAt: "2026-10-03T00:00:00Z" }, // undated
        { id: "t6", assigneeId: "someone-else", autoKey: null, dueDate: "2026-10-01T00:00:00Z", createdAt: "2026-10-01T00:00:00Z" },
        { id: "t7", assigneeId: null, autoKey: null, dueDate: "2026-10-01T00:00:00Z", createdAt: "2026-10-01T00:00:00Z" },
      ],
    });
    const asha = result.editors.find((e) => e.editorId === "e1")!;
    expect(asha.tasksOpen).toBe(5);
    expect(asha.editTasksOpen).toBe(1);
    expect(asha.tasksOverdue).toBe(1);
    expect(asha.tasksDueThisWeek).toBe(2);
  });

  test("a task due earlier this week counts as overdue, not due this week", () => {
    const result = buildEditorWorkload({
      editors,
      now,
      reels: [],
      tasks: [{ id: "t1", assigneeId: "e1", autoKey: null, dueDate: "2026-10-12T00:00:00Z", createdAt: "2026-10-01T00:00:00Z" }],
    });
    const asha = result.editors[0];
    expect(asha.tasksOverdue).toBe(1);
    expect(asha.tasksDueThisWeek).toBe(0);
  });

  test("oldest open item is the earliest of reels and tasks, with its age in days", () => {
    const result = buildEditorWorkload({
      editors,
      now,
      reels: [
        { id: "r1", videoEditorId: "e1", videoStatus: "in_editing", createdAt: "2026-10-10T06:30:00Z", clientId: "c1", clientName: "Acme", label: "Diwali offers" },
      ],
      tasks: [
        { id: "t1", assigneeId: "e1", autoKey: null, dueDate: null, createdAt: "2026-10-05T06:30:00Z", title: "Fix intro", clientName: "Acme" },
      ],
    });
    const asha = result.editors.find((e) => e.editorId === "e1")!;
    expect(asha.oldestOpen).toMatchObject({ kind: "task", id: "t1", label: "Fix intro", ageDays: 10 });
    expect(result.editors.find((e) => e.editorId === "e3")!.oldestOpen).toBeNull();
  });

  test("busiest editors come first and an editor with nothing is still listed", () => {
    const result = buildEditorWorkload({
      editors,
      now,
      reels: [
        { id: "r1", videoEditorId: "e2", videoStatus: "in_editing", createdAt: "2026-10-10T00:00:00Z", clientId: "c1" },
        { id: "r2", videoEditorId: "e2", videoStatus: "in_editing", createdAt: "2026-10-10T00:00:00Z", clientId: "c1" },
        { id: "r3", videoEditorId: "e1", videoStatus: "in_editing", createdAt: "2026-10-10T00:00:00Z", clientId: "c1" },
      ],
      tasks: [],
    });
    expect(result.editors.map((e) => e.editorId)).toEqual(["e2", "e1", "e3"]);
  });

  test("reels assigned to a user who is not in the editor list are ignored, not crashed on", () => {
    const result = buildEditorWorkload({
      editors,
      now,
      tasks: [],
      reels: [{ id: "r1", videoEditorId: "ghost", videoStatus: "in_editing", createdAt: "2026-10-10T00:00:00Z", clientId: "c1" }],
    });
    expect(result.editors.every((e) => e.reelsOpen === 0)).toBe(true);
    expect(result.unassignedReels).toBe(0);
  });
});

test.describe("dashboard access", () => {
  test("scope by role", () => {
    expect(dashboardScopeForRole("DIRECTOR")).toBe("all");
    expect(dashboardScopeForRole("PROJECT_MANAGER")).toBe("all");
    expect(dashboardScopeForRole("TEAM_MANAGER")).toBe("own_teams");
    for (const role of ["TEAM_MEMBER", "ACCOUNTANT", "CLIENT", "UNASSIGNED", "SUPER_ADMIN", undefined, null]) {
      expect(dashboardScopeForRole(role as string | null | undefined)).toBeNull();
    }
  });

  test("the route list matches the scope", () => {
    for (const role of ["DIRECTOR", "PROJECT_MANAGER", "TEAM_MANAGER"] as const) {
      expect(canAccessRoute(role as never, "/content-dashboard")).toBe(true);
    }
    for (const role of ["TEAM_MEMBER", "ACCOUNTANT", "CLIENT", "UNASSIGNED"] as const) {
      expect(canAccessRoute(role as never, "/content-dashboard")).toBe(false);
    }
  });
});

// Written but not run by default: needs the app running with an authenticated session.
test.describe("GET /api/content-dashboard (running app)", () => {
  test.skip(
    process.env.CONTENT_DASHBOARD_API_TESTS !== "1",
    "set CONTENT_DASHBOARD_API_TESTS=1 with an authenticated storage state against a NON-production database",
  );

  test("rejects a malformed month", async ({ request }) => {
    const res = await request.get("/api/content-dashboard?month=2026-13");
    expect(res.status()).toBe(400);
  });

  test("returns clients, below-pace list and editors", async ({ request }) => {
    const res = await request.get("/api/content-dashboard?month=2026-10");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data.clients)).toBe(true);
    expect(Array.isArray(body.data.belowPace)).toBe(true);
    expect(Array.isArray(body.data.editors)).toBe(true);
    expect(body.data.totals.belowPace).toBe(body.data.belowPace.length);
  });
});
