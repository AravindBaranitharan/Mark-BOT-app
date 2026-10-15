/**
 * Topic revision history: pure unit tests. No server or database needed.
 *   - src/lib/topic-revisions/diff.ts    (line diff)
 *   - src/lib/topic-revisions/plan.ts    (which revisions an edit calls for)
 *   - src/lib/topic-revisions/shared.ts  (topic content serialisation)
 */
import { test, expect } from "@playwright/test";
import { diffLines, diffStats } from "../../src/lib/topic-revisions/diff";
import { planTopicRevisions, type TopicSnapshot } from "../../src/lib/topic-revisions/plan";
import {
  parseTopicContent,
  revisionDisplayText,
  serializeTopicContent,
} from "../../src/lib/topic-revisions/shared";

test.describe("diffLines", () => {
  test("identical text is all unchanged", () => {
    const lines = diffLines("a\nb\nc", "a\nb\nc");
    expect(lines.every((l) => l.type === "same")).toBe(true);
    expect(lines.map((l) => l.text)).toEqual(["a", "b", "c"]);
  });

  test("empty to text is all additions, text to empty is all removals", () => {
    expect(diffLines("", "x\ny")).toEqual([
      { type: "add", text: "x" },
      { type: "add", text: "y" },
    ]);
    expect(diffLines("x\ny", "")).toEqual([
      { type: "remove", text: "x" },
      { type: "remove", text: "y" },
    ]);
    expect(diffLines("", "")).toEqual([]);
  });

  test("marks a changed line as one removal and one addition", () => {
    const lines = diffLines("hook\nbody\ncta", "hook\nnew body\ncta");
    expect(lines).toEqual([
      { type: "same", text: "hook" },
      { type: "remove", text: "body" },
      { type: "add", text: "new body" },
      { type: "same", text: "cta" },
    ]);
    expect(diffStats(lines)).toEqual({ added: 1, removed: 1 });
  });

  test("handles an inserted line in the middle", () => {
    const lines = diffLines("a\nc\nd", "a\nb\nc\nd");
    expect(lines.filter((l) => l.type === "add")).toEqual([{ type: "add", text: "b" }]);
    expect(lines.filter((l) => l.type === "remove")).toEqual([]);
  });

  test("rebuilds both sides from the diff", () => {
    const before = "one\ntwo\nthree\nfour\nfive";
    const after = "one\n2\nthree\nfive\nsix";
    const lines = diffLines(before, after);
    expect(lines.filter((l) => l.type !== "add").map((l) => l.text).join("\n")).toBe(before);
    expect(lines.filter((l) => l.type !== "remove").map((l) => l.text).join("\n")).toBe(after);
  });

  test("treats CRLF and LF the same", () => {
    const lines = diffLines("a\r\nb", "a\nb");
    expect(lines.every((l) => l.type === "same")).toBe(true);
  });

  test("stays correct on a large rewrite", () => {
    const before = Array.from({ length: 3000 }, (_, i) => `old ${i}`).join("\n");
    const after = Array.from({ length: 3000 }, (_, i) => `new ${i}`).join("\n");
    const lines = diffLines(before, after);
    expect(diffStats(lines)).toEqual({ added: 3000, removed: 3000 });
  });
});

const base: TopicSnapshot = {
  name: "5 myths",
  description: "Angle",
  status: "draft",
  script: "Old script",
  scriptStatus: "draft",
};

test.describe("planTopicRevisions", () => {
  test("no change plans nothing", () => {
    expect(planTopicRevisions(base, { ...base })).toEqual([]);
  });

  test("status-only changes are not revisions", () => {
    expect(
      planTopicRevisions(base, { ...base, status: "approved", scriptStatus: "approved" }),
    ).toEqual([]);
  });

  test("a script change plans a script revision of the new text and keeps the original", () => {
    const plan = planTopicRevisions(base, { ...base, script: "New script", scriptStatus: "in_review" });
    expect(plan).toHaveLength(1);
    expect(plan[0].kind).toBe("script");
    expect(plan[0].next).toEqual({ content: "New script", status: "in_review" });
    expect(plan[0].previous).toEqual({ content: "Old script", status: "draft" });
  });

  test("the first script ever written has no original to keep", () => {
    const plan = planTopicRevisions({ ...base, script: null }, { ...base, script: "First draft" });
    expect(plan[0].previous).toBeNull();
    expect(plan[0].next.content).toBe("First draft");
  });

  test("clearing the script is recorded as empty content", () => {
    const plan = planTopicRevisions(base, { ...base, script: null });
    expect(plan[0].next.content).toBe("");
  });

  test("a name or description change plans a topic revision with JSON content", () => {
    const plan = planTopicRevisions(base, { ...base, name: "6 myths", description: null });
    expect(plan).toHaveLength(1);
    expect(plan[0].kind).toBe("topic");
    expect(parseTopicContent(plan[0].next.content)).toEqual({ name: "6 myths", description: null });
    expect(parseTopicContent(plan[0].previous!.content)).toEqual({
      name: "5 myths",
      description: "Angle",
    });
  });

  test("changing both plans both kinds", () => {
    const plan = planTopicRevisions(base, { ...base, name: "x", script: "y" });
    expect(plan.map((p) => p.kind).sort()).toEqual(["script", "topic"]);
  });
});

test.describe("topic revision content", () => {
  test("round-trips and rejects junk", () => {
    const content = serializeTopicContent({ name: "A", description: null });
    expect(parseTopicContent(content)).toEqual({ name: "A", description: null });
    expect(parseTopicContent("not json")).toBeNull();
    expect(parseTopicContent("{}")).toBeNull();
  });

  test("display text is readable for topics and untouched for scripts", () => {
    const content = serializeTopicContent({ name: "A", description: "B" });
    expect(revisionDisplayText("topic", content)).toBe("Name: A\nDescription: B");
    expect(revisionDisplayText("script", "raw text")).toBe("raw text");
    expect(revisionDisplayText("topic", "legacy plain")).toBe("legacy plain");
  });
});
