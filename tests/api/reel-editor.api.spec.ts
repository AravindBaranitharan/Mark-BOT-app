/**
 * Video editor assignment on reels.
 *  - Pure rules (src/lib/reel-editor/rules.ts): no server, no DB.
 *  - Auth guards: only hit the 401 path, which returns before any database access.
 */
import { test, expect } from "@playwright/test";
import {
  EDITOR_QUEUE_STATUSES,
  editorChanged,
  holdsEditorFunction,
  isEligibleReelEditor,
  isInEditorQueue,
  needsDirectEditorNotice,
  reelEditorDisplayName,
  reelEditorLink,
  resolveEditorUpdate,
} from "../../src/lib/reel-editor/rules";
import { resolveWorkFunctions } from "../../src/lib/work-roles/resolve";

const BASE = "http://localhost:3001";

test.describe("holdsEditorFunction", () => {
  test("video editors and editing heads qualify", () => {
    expect(holdsEditorFunction(["video_editor"])).toBe(true);
    expect(holdsEditorFunction(["editing_head"])).toBe(true);
    expect(holdsEditorFunction(new Set(["script_writer", "video_editor"]))).toBe(true);
  });

  test("other functions do not", () => {
    expect(holdsEditorFunction([])).toBe(false);
    expect(holdsEditorFunction(["script_writer", "videographer", "content_head"])).toBe(false);
  });

  test("works with functions derived from titles and positions", () => {
    expect(holdsEditorFunction(resolveWorkFunctions([{ title: "Video Editor" }]))).toBe(true);
    expect(holdsEditorFunction(resolveWorkFunctions([{ title: "Video Editing Head" }]))).toBe(true);
    // Staff whose only marker is the position text (the old dropdown list)
    expect(holdsEditorFunction(resolveWorkFunctions([], "Executive Video Editor"))).toBe(true);
    expect(holdsEditorFunction(resolveWorkFunctions([{ title: "Scriptwriter" }]))).toBe(false);
  });
});

test.describe("isEligibleReelEditor", () => {
  test("a member of the client's team is eligible whatever their function", () => {
    expect(isEligibleReelEditor({ functions: [], onClientTeam: true, role: "TEAM_MEMBER" })).toBe(true);
  });

  test("an editor on another team is eligible", () => {
    expect(
      isEligibleReelEditor({ functions: ["video_editor"], onClientTeam: false, role: "TEAM_MEMBER" }),
    ).toBe(true);
  });

  test("a Director or Project Manager is eligible", () => {
    expect(isEligibleReelEditor({ functions: [], onClientTeam: false, role: "DIRECTOR" })).toBe(true);
    expect(isEligibleReelEditor({ functions: [], onClientTeam: false, role: "PROJECT_MANAGER" })).toBe(true);
  });

  test("anyone else off the team without an editor role is not", () => {
    expect(
      isEligibleReelEditor({ functions: ["script_writer"], onClientTeam: false, role: "TEAM_MEMBER" }),
    ).toBe(false);
    expect(isEligibleReelEditor({ functions: [], onClientTeam: false, role: "CLIENT" })).toBe(false);
    expect(isEligibleReelEditor({ functions: [], onClientTeam: false })).toBe(false);
  });
});

test.describe("reelEditorDisplayName", () => {
  test("prefers the assigned user's name over the legacy text", () => {
    expect(reelEditorDisplayName({ videoEditor: "Old Name", videoEditorUser: { name: "Asha" } })).toBe("Asha");
  });

  test("falls back to the legacy free text", () => {
    expect(reelEditorDisplayName({ videoEditor: "Freelancer", videoEditorUser: null })).toBe("Freelancer");
    expect(reelEditorDisplayName({ videoEditor: "  Ravi ", videoEditorUser: { name: " " } })).toBe("Ravi");
  });

  test("is null when nobody is set", () => {
    expect(reelEditorDisplayName({})).toBeNull();
    expect(reelEditorDisplayName({ videoEditor: "  ", videoEditorUser: { name: null } })).toBeNull();
  });
});

test.describe("editorChanged", () => {
  test("a request that does not touch the editor is not a change", () => {
    expect(editorChanged("u1", undefined)).toBe(false);
  });

  test("detects a new, different or cleared editor", () => {
    expect(editorChanged(null, "u1")).toBe(true);
    expect(editorChanged("u1", "u2")).toBe(true);
    expect(editorChanged("u1", null)).toBe(true);
  });

  test("re-sending the same editor is not a change", () => {
    expect(editorChanged("u1", "u1")).toBe(false);
    expect(editorChanged(null, null)).toBe(false);
    expect(editorChanged(undefined, null)).toBe(false);
  });
});

test.describe("resolveEditorUpdate", () => {
  test("an id is the assignment; the name text is filled in later", () => {
    expect(resolveEditorUpdate({ videoEditorId: "u1" })).toEqual({ videoEditorId: "u1" });
    expect(resolveEditorUpdate({ videoEditorId: "u1", videoEditor: "ignored" })).toEqual({
      videoEditorId: "u1",
    });
  });

  test("null clears the editor and the name", () => {
    expect(resolveEditorUpdate({ videoEditorId: null })).toEqual({
      videoEditorId: null,
      videoEditor: null,
    });
  });

  test("null with free text keeps the text (Freelancer)", () => {
    expect(resolveEditorUpdate({ videoEditorId: null, videoEditor: "Freelancer" })).toEqual({
      videoEditorId: null,
      videoEditor: "Freelancer",
    });
  });

  test("free text alone replaces the assigned user", () => {
    expect(resolveEditorUpdate({ videoEditor: "Freelancer" })).toEqual({
      videoEditorId: null,
      videoEditor: "Freelancer",
    });
  });

  test("a request that does not mention the editor changes nothing", () => {
    expect(resolveEditorUpdate({})).toEqual({});
  });
});

test.describe("needsDirectEditorNotice", () => {
  test("the card tells the editor; only a card that could not be made needs a direct notice", () => {
    expect(needsDirectEditorNotice("no_column")).toBe(true);
    expect(needsDirectEditorNotice("error")).toBe(true);
    for (const reason of [undefined, "exists", "assignee_updated", "exists_completed", "editing_over"]) {
      expect(needsDirectEditorNotice(reason)).toBe(false);
    }
  });
});

test.describe("My Work editor queue", () => {
  test("reels in editing or waiting on QC are on the editor's plate", () => {
    for (const status of ["not_started", "in_editing", "in_qc", "IN_EDITING"]) {
      expect(isInEditorQueue(status)).toBe(true);
    }
  });

  test("finished reels are not", () => {
    for (const status of ["stashed", "completed", "posted", "delivered", "", null, undefined]) {
      expect(isInEditorQueue(status as string | null | undefined)).toBe(false);
    }
    expect(EDITOR_QUEUE_STATUSES).not.toContain("completed");
  });
});

test.describe("reelEditorLink", () => {
  test("opens the topic flow for a topic-driven reel", () => {
    expect(reelEditorLink({ clientId: "c1", clientTopicId: "t1" })).toBe("/my-work/topics/c1/t1");
  });

  test("falls back to the dashboard otherwise", () => {
    expect(reelEditorLink({ clientId: "c1", clientTopicId: null })).toBe("/dashboard");
    expect(reelEditorLink({})).toBe("/dashboard");
  });
});

// The 401 guard returns before any database access, so these are safe against any environment.
test.describe("auth guards", () => {
  test("POST /api/reels requires a session", async ({ request }) => {
    const res = await request.post(`${BASE}/api/reels`, {
      data: { shootId: "x", reels: [{ shootId: "x", topics: "t", videoEditorId: "u1" }] },
    });
    expect(res.status()).toBe(401);
  });

  test("PUT /api/reels requires a session", async ({ request }) => {
    const res = await request.put(`${BASE}/api/reels`, {
      data: { reels: [{ id: "r1", videoEditorId: "u1" }] },
    });
    expect(res.status()).toBe(401);
  });

  test("GET /api/clients/:id/reel-editors requires a session", async ({ request }) => {
    const res = await request.get(`${BASE}/api/clients/c1/reel-editors`);
    expect(res.status()).toBe(401);
  });

  test("GET /api/my-work requires a session", async ({ request }) => {
    const res = await request.get(`${BASE}/api/my-work`);
    expect(res.status()).toBe(401);
  });
});

// Behaviour that needs seeded data (an org with a client, a team and editors) and an
// authenticated manager. Written for a disposable test database; not meant to run against
// shared data. Enable by setting REEL_EDITOR_DB_TESTS=1 and providing the ids below.
test.describe("assignment against a database", () => {
  test.skip(!process.env.REEL_EDITOR_DB_TESTS, "needs a seeded test database and a signed-in manager");

  const shootId = process.env.TEST_SHOOT_ID ?? "";
  const editorId = process.env.TEST_EDITOR_ID ?? "";
  const outsiderId = process.env.TEST_OUTSIDER_ID ?? ""; // active, same org, no editor role, off the client's team
  const foreignUserId = process.env.TEST_FOREIGN_ORG_USER_ID ?? "";

  test("creating a reel with an eligible editor stores the id and mirrors the name", async ({ request }) => {
    const res = await request.post(`${BASE}/api/reels`, {
      data: { shootId, reels: [{ shootId, topics: "editor test", videoEditorId: editorId }] },
    });
    expect(res.status()).toBe(200);
    const reel = (await res.json()).data[0];
    expect(reel.videoEditorId).toBe(editorId);
    expect(reel.videoEditor).toBeTruthy();
  });

  test("an editor from another organization is rejected", async ({ request }) => {
    const res = await request.post(`${BASE}/api/reels`, {
      data: { shootId, reels: [{ shootId, topics: "editor test", videoEditorId: foreignUserId }] },
    });
    expect(res.status()).toBe(400);
  });

  test("a user with no editor role and off the client's team is rejected", async ({ request }) => {
    const res = await request.post(`${BASE}/api/reels`, {
      data: { shootId, reels: [{ shootId, topics: "editor test", videoEditorId: outsiderId }] },
    });
    expect(res.status()).toBe(400);
  });

  test("free text replaces the assigned editor and null clears it", async ({ request }) => {
    const created = await request.post(`${BASE}/api/reels`, {
      data: { shootId, reels: [{ shootId, topics: "editor test 2", videoEditorId: editorId }] },
    });
    const reelId = (await created.json()).data[0].id;

    const freelance = await request.put(`${BASE}/api/reels`, {
      data: { reels: [{ id: reelId, videoEditor: "Freelancer" }] },
    });
    const afterText = (await freelance.json()).data[0];
    expect(afterText.videoEditorId).toBeNull();
    expect(afterText.videoEditor).toBe("Freelancer");

    const cleared = await request.put(`${BASE}/api/reels`, {
      data: { reels: [{ id: reelId, videoEditorId: null }] },
    });
    const afterClear = (await cleared.json()).data[0];
    expect(afterClear.videoEditorId).toBeNull();
    expect(afterClear.videoEditor).toBeNull();
  });
});
