/**
 * Shared script-writing queue — pure unit tests for src/lib/my-work/script-queue.ts
 * No server or database is needed.
 */
import { test, expect } from "@playwright/test";
import {
  canClaimTopic,
  canReleaseTopic,
  scriptWriterTeamIds,
} from "../../src/lib/my-work/script-queue";

const open = { scriptWriterId: null, status: "draft", scriptStatus: "draft" };

test.describe("canClaimTopic", () => {
  test("an unassigned, live topic with an editable script can be claimed", () => {
    expect(canClaimTopic(open)).toBe(true);
    expect(canClaimTopic({ ...open, scriptStatus: "in_review" })).toBe(true);
    expect(canClaimTopic({ ...open, scriptStatus: "changes_requested" })).toBe(true);
    expect(canClaimTopic({ ...open, status: "approved" })).toBe(true);
  });

  test("an assigned topic cannot be claimed", () => {
    expect(canClaimTopic({ ...open, scriptWriterId: "u1" })).toBe(false);
  });

  test("a rejected topic cannot be claimed", () => {
    expect(canClaimTopic({ ...open, status: "rejected" })).toBe(false);
  });

  test("a locked script cannot be claimed", () => {
    for (const scriptStatus of ["approved", "rejected", "on_hold"]) {
      expect(canClaimTopic({ ...open, scriptStatus })).toBe(false);
    }
  });
});

test.describe("canReleaseTopic", () => {
  test("only the current writer, and only while draft or in review", () => {
    expect(canReleaseTopic({ scriptWriterId: "u1", scriptStatus: "draft" }, "u1")).toBe(true);
    expect(canReleaseTopic({ scriptWriterId: "u1", scriptStatus: "in_review" }, "u1")).toBe(true);
    expect(canReleaseTopic({ scriptWriterId: "u2", scriptStatus: "draft" }, "u1")).toBe(false);
    expect(canReleaseTopic({ scriptWriterId: null, scriptStatus: "draft" }, "u1")).toBe(false);
    for (const scriptStatus of ["changes_requested", "approved", "rejected", "on_hold"]) {
      expect(canReleaseTopic({ scriptWriterId: "u1", scriptStatus }, "u1")).toBe(false);
    }
  });
});

test.describe("scriptWriterTeamIds", () => {
  test("keeps the teams where the title is a script writer", () => {
    expect(
      scriptWriterTeamIds([
        { teamId: "a", role: "member", title: "Script Writer" },
        { teamId: "b", role: "member", title: "Video Editor" },
        { teamId: "c", role: "member", title: "Content Writer" },
        { teamId: "d", role: "member", title: null },
      ]),
    ).toEqual(["a", "c"]);
  });

  test("a team manager is not in the queue, and a Content Head is not a plain writer", () => {
    expect(
      scriptWriterTeamIds([
        { teamId: "a", role: "manager", title: "Script Writer" },
        { teamId: "b", role: "member", title: "Content Head" },
      ]),
    ).toEqual([]);
  });
});
