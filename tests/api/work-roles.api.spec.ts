/**
 * Work function mapping and privileged titles (pure unit tests: no server, no DB).
 */
import { test, expect } from "@playwright/test";
import {
  functionsForTitle,
  isPrivilegedTitle,
  resolveWorkFunctions,
} from "../../src/lib/work-roles/resolve";

test.describe("functionsForTitle", () => {
  test("maps the team role presets to their jobs", () => {
    expect(functionsForTitle("Scriptwriter")).toEqual(["script_writer"]);
    expect(functionsForTitle("Sales Executive")).toEqual(["sales"]);
    expect(functionsForTitle("Content Head")).toEqual(["content_head"]);
    expect(functionsForTitle("Video Editing Head")).toEqual(["editing_head"]);
    expect(functionsForTitle("Video Editor")).toEqual(["video_editor"]);
    expect(functionsForTitle("Social Media Manager")).toEqual(["social_media_manager"]);
  });

  test("a head title is not also the plain role it leads", () => {
    expect(functionsForTitle("Video Editing Head")).not.toContain("video_editor");
    expect(functionsForTitle("Content Head")).not.toContain("script_writer");
  });

  test("unknown or empty titles have no function", () => {
    expect(functionsForTitle("Account Manager")).toEqual([]);
    expect(functionsForTitle("")).toEqual([]);
    expect(functionsForTitle(null)).toEqual([]);
  });

  test("aliases match whole words only", () => {
    expect(functionsForTitle("Wholesale buyer")).toEqual([]);
  });
});

test.describe("resolveWorkFunctions", () => {
  test("collects the jobs across a person's memberships", () => {
    const fns = resolveWorkFunctions([{ title: "Scriptwriter" }, { title: "Video Editor" }, { title: null }]);
    expect([...fns].sort()).toEqual(["script_writer", "video_editor"]);
  });
});

test.describe("privileged titles", () => {
  test("sales and both heads are privileged", () => {
    expect(isPrivilegedTitle("Sales Executive")).toBe(true);
    expect(isPrivilegedTitle("Content Head")).toBe(true);
    expect(isPrivilegedTitle("Video Editing Head")).toBe(true);
  });

  test("ordinary team roles are not", () => {
    expect(isPrivilegedTitle("Scriptwriter")).toBe(false);
    expect(isPrivilegedTitle("Video Editor")).toBe(false);
    expect(isPrivilegedTitle(null)).toBe(false);
    expect(isPrivilegedTitle("Account Manager")).toBe(false);
  });
});
