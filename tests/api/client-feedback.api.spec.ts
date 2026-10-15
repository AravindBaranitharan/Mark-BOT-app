/**
 * Staff-recorded client feedback: pure unit tests for the zod schemas and labels.
 * No server or database needed.
 *   - src/lib/client-feedback/constants.ts
 */
import { test, expect } from "@playwright/test";
import {
  createFeedbackSchema,
  getFeedbackChannelLabel,
  getFeedbackResponse,
  listFeedbackQuerySchema,
  recordResponseSchema,
} from "../../src/lib/client-feedback/constants";

test.describe("createFeedbackSchema", () => {
  test("accepts the minimum and defaults nothing else", () => {
    const r = createFeedbackSchema.safeParse({ subjectType: "topic", subjectId: "abc" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.sharedAt).toBeUndefined();
  });

  test("accepts an ISO date, a date-only value and a channel", () => {
    const iso = createFeedbackSchema.safeParse({
      subjectType: "reel",
      subjectId: "r1",
      sharedAt: "2026-10-15T10:30:00.000Z",
      channel: "whatsapp",
    });
    expect(iso.success).toBe(true);
    if (iso.success) {
      expect(iso.data.sharedAt).toBeInstanceOf(Date);
      expect(iso.data.sharedAt?.toISOString()).toBe("2026-10-15T10:30:00.000Z");
    }
    expect(
      createFeedbackSchema.safeParse({ subjectType: "script", subjectId: "s1", sharedAt: "2026-10-15" })
        .success,
    ).toBe(true);
  });

  test("rejects bad subject type, empty id, bad date and unknown channel", () => {
    expect(createFeedbackSchema.safeParse({ subjectType: "invoice", subjectId: "x" }).success).toBe(false);
    expect(createFeedbackSchema.safeParse({ subjectType: "topic", subjectId: "  " }).success).toBe(false);
    expect(
      createFeedbackSchema.safeParse({ subjectType: "topic", subjectId: "x", sharedAt: "yesterday-ish" })
        .success,
    ).toBe(false);
    expect(
      createFeedbackSchema.safeParse({ subjectType: "topic", subjectId: "x", channel: "pigeon" }).success,
    ).toBe(false);
  });
});

test.describe("recordResponseSchema", () => {
  test("approved needs no notes", () => {
    expect(recordResponseSchema.safeParse({ response: "approved" }).success).toBe(true);
  });

  test("changes requested requires notes", () => {
    expect(recordResponseSchema.safeParse({ response: "changes_requested" }).success).toBe(false);
    expect(recordResponseSchema.safeParse({ response: "changes_requested", notes: "   " }).success).toBe(false);
    expect(recordResponseSchema.safeParse({ response: "changes_requested", notes: null }).success).toBe(false);
    const ok = recordResponseSchema.safeParse({
      response: "changes_requested",
      notes: " Shorten the intro ",
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.notes).toBe("Shorten the intro");
  });

  test("no_response and pending are valid; unknown responses are not", () => {
    expect(recordResponseSchema.safeParse({ response: "no_response" }).success).toBe(true);
    expect(recordResponseSchema.safeParse({ response: "pending" }).success).toBe(true);
    expect(recordResponseSchema.safeParse({ response: "maybe" }).success).toBe(false);
    expect(recordResponseSchema.safeParse({}).success).toBe(false);
  });

  test("parses respondedAt to a Date and rejects garbage", () => {
    const r = recordResponseSchema.safeParse({ response: "approved", respondedAt: "2026-10-16T08:00:00Z" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.respondedAt).toBeInstanceOf(Date);
    expect(recordResponseSchema.safeParse({ response: "approved", respondedAt: "nope" }).success).toBe(false);
  });
});

test.describe("listFeedbackQuerySchema and labels", () => {
  test("filters are optional but validated", () => {
    expect(listFeedbackQuerySchema.safeParse({}).success).toBe(true);
    expect(listFeedbackQuerySchema.safeParse({ subjectType: "reel", subjectId: "r1" }).success).toBe(true);
    expect(listFeedbackQuerySchema.safeParse({ subjectType: "nope" }).success).toBe(false);
  });

  test("labels fall back sensibly", () => {
    expect(getFeedbackResponse("changes_requested").label).toBe("Changes requested");
    expect(getFeedbackResponse("weird").value).toBe("pending");
    expect(getFeedbackChannelLabel("call")).toBe("Phone call");
    expect(getFeedbackChannelLabel("telegram")).toBe("telegram");
    expect(getFeedbackChannelLabel(null)).toBe("");
  });
});
