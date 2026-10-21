/**
 * Client onboarding meeting notes (SRD stage 2: "Record the onboarding meeting date and notes").
 * - Validation and date helpers are pure unit tests (no server, no DB):
 *     src/lib/onboarding-notes/constants.ts
 * - The HTTP checks only hit the auth guards (no session => 401, nothing is read or written).
 */
import { test, expect } from "@playwright/test";
import {
  MAX_ONBOARDING_NOTES,
  createOnboardingNoteSchema,
  dateToYmd,
  isValidYmd,
  updateOnboardingNoteSchema,
  ymdToDate,
} from "../../src/lib/onboarding-notes/constants";

const BASE = process.env.BASE_URL || "http://localhost:3001";

test.describe("isValidYmd", () => {
  test("accepts real calendar dates", () => {
    expect(isValidYmd("2026-10-15")).toBe(true);
    expect(isValidYmd("2028-02-29")).toBe(true); // leap year
  });

  test("rejects impossible dates and other formats", () => {
    expect(isValidYmd("2026-02-30")).toBe(false);
    expect(isValidYmd("2027-02-29")).toBe(false);
    expect(isValidYmd("2026-13-01")).toBe(false);
    expect(isValidYmd("15/10/2026")).toBe(false);
    expect(isValidYmd("2026-10-15T00:00:00Z")).toBe(false);
    expect(isValidYmd("")).toBe(false);
  });
});

test.describe("date round trip", () => {
  test("a YYYY-MM-DD string maps to UTC midnight and back, with no day shift", () => {
    const d = ymdToDate("2026-10-15");
    expect(d.toISOString()).toBe("2026-10-15T00:00:00.000Z");
    expect(dateToYmd(d)).toBe("2026-10-15");
    expect(dateToYmd(ymdToDate("2026-01-01"))).toBe("2026-01-01");
    expect(dateToYmd(ymdToDate("2026-12-31"))).toBe("2026-12-31");
  });
});

test.describe("createOnboardingNoteSchema", () => {
  test("accepts a date and notes, and trims both", () => {
    const r = createOnboardingNoteSchema.safeParse({
      meetingDate: " 2026-10-15 ",
      notes: "  Brand guidelines shared.  ",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).toEqual({
        meetingDate: "2026-10-15",
        notes: "Brand guidelines shared.",
      });
    }
  });

  test("requires both the date and the notes", () => {
    expect(createOnboardingNoteSchema.safeParse({ notes: "x" }).success).toBe(false);
    expect(createOnboardingNoteSchema.safeParse({ meetingDate: "2026-10-15" }).success).toBe(false);
    expect(createOnboardingNoteSchema.safeParse({}).success).toBe(false);
    expect(createOnboardingNoteSchema.safeParse(undefined).success).toBe(false);
  });

  test("rejects blank notes and a bad date", () => {
    expect(
      createOnboardingNoteSchema.safeParse({ meetingDate: "2026-10-15", notes: "   " }).success,
    ).toBe(false);
    expect(
      createOnboardingNoteSchema.safeParse({ meetingDate: "2026-02-30", notes: "x" }).success,
    ).toBe(false);
    expect(
      createOnboardingNoteSchema.safeParse({ meetingDate: "tomorrow", notes: "x" }).success,
    ).toBe(false);
  });

  test("caps the notes length", () => {
    const ok = "a".repeat(MAX_ONBOARDING_NOTES);
    expect(
      createOnboardingNoteSchema.safeParse({ meetingDate: "2026-10-15", notes: ok }).success,
    ).toBe(true);
    expect(
      createOnboardingNoteSchema.safeParse({ meetingDate: "2026-10-15", notes: ok + "a" }).success,
    ).toBe(false);
  });

  test("rejects non-string values", () => {
    expect(
      createOnboardingNoteSchema.safeParse({ meetingDate: 20261015, notes: "x" }).success,
    ).toBe(false);
    expect(
      createOnboardingNoteSchema.safeParse({ meetingDate: "2026-10-15", notes: { a: 1 } }).success,
    ).toBe(false);
  });

  test("drops keys the client must not set", () => {
    const r = createOnboardingNoteSchema.safeParse({
      meetingDate: "2026-10-15",
      notes: "x",
      organizationId: "other-org",
      clientId: "other-client",
      createdById: "someone-else",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(Object.keys(r.data).sort()).toEqual(["meetingDate", "notes"]);
  });
});

test.describe("updateOnboardingNoteSchema", () => {
  test("accepts a partial update", () => {
    expect(updateOnboardingNoteSchema.safeParse({ notes: "Updated" }).success).toBe(true);
    expect(updateOnboardingNoteSchema.safeParse({ meetingDate: "2026-10-16" }).success).toBe(true);
  });

  test("rejects an empty update and invalid values", () => {
    expect(updateOnboardingNoteSchema.safeParse({}).success).toBe(false);
    expect(updateOnboardingNoteSchema.safeParse({ notes: "" }).success).toBe(false);
    expect(updateOnboardingNoteSchema.safeParse({ meetingDate: "2026-02-30" }).success).toBe(false);
  });
});

test.describe("onboarding notes endpoints stay behind auth", () => {
  test("GET /api/clients/[id]/onboarding-notes returns 401 without a session", async ({ request }) => {
    const res = await request.get(`${BASE}/api/clients/non-existent-id/onboarding-notes`);
    expect(res.status()).toBe(401);
  });

  test("POST /api/clients/[id]/onboarding-notes returns 401 without a session", async ({ request }) => {
    const res = await request.post(`${BASE}/api/clients/non-existent-id/onboarding-notes`, {
      data: { meetingDate: "2026-10-15", notes: "x" },
    });
    expect(res.status()).toBe(401);
  });

  test("PATCH and DELETE on one note return 401 without a session", async ({ request }) => {
    const url = `${BASE}/api/clients/non-existent-id/onboarding-notes/non-existent-note`;
    expect((await request.patch(url, { data: { notes: "x" } })).status()).toBe(401);
    expect((await request.delete(url)).status()).toBe(401);
  });
});
