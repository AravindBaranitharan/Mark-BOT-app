/**
 * Sales case sheet definition and validation (pure unit tests: no server, no DB).
 */
import { test, expect } from "@playwright/test";
import {
  CASE_SHEET_FIELDS,
  CASE_SHEET_SECTIONS,
  buildCaseSheetSchema,
  countAnswered,
  countVisibleFields,
  isFieldVisible,
  normalizeStoredData,
} from "../../src/lib/case-sheet/fields";

const schema = buildCaseSheetSchema();

const fullSheet = {
  enquiryDate: "2026-10-01",
  leadSource: "Instagram",
  clientName: "Asha Rao",
  brandName: "Asha Interiors",
  industry: "Interior design",
  phone: "+91 98765 43210",
  email: "asha@example.com",
  onlineLinks: "https://instagram.com/asha\nhttps://asha.example.com",
  salesPerson: "Ravi",
  contactReason: "Saw our reels",
  mainProblem: "No consistent leads",
  serviceWanted: "Social Media Management",
  primaryGoal: "Leads",
  targetAudience: "Homeowners in Bengaluru",
  expectedResults: "20 leads a month",
  expectedTimeline: "3 months",
  finalDecisionMaker: "Yes",
  businessStage: "Growing",
  onlinePresence: "Basic",
  existingTeam: "Freelancers",
  workedWithAgency: "Yes",
  switchReason: "Poor communication",
  monthlyBudget: "50k - 70k",
  constraints: "No stock footage",
  callDate: "2026-10-03",
  callHandledBy: "Meera",
  challengesDiscussed: "Low reach",
  clientExpectations: "Weekly reports",
  actualRequirement: "Reels plus reporting",
  objections: "Price",
  nextFollowUpDate: "2026-10-10",
  recordingLink: "https://meet.example.com/abc",
  serviceProposed: "Social Media Management",
  scopeOfWork: "Strategy, shoots, editing, posting",
  deliverables: "12 reels, 8 posts per month",
  proposedTimeline: "Start Nov 1",
  quotedPrice: 75000,
  paymentStructure: "Monthly",
  finalPrice: 70000,
  paymentStatus: "Pending",
  invoiceStatus: "Not raised",
  agreementStatus: "Sent for signature",
};

test.describe("case sheet definition", () => {
  test("has the five sections and unique field keys", () => {
    expect(CASE_SHEET_SECTIONS.map((s) => s.title)).toEqual([
      "Lead details",
      "Discovery",
      "Qualification",
      "Call details",
      "Proposal and payment",
    ]);
    const keys = CASE_SHEET_FIELDS.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(Object.keys(fullSheet).length);
  });

  test("the full fixture covers every field", () => {
    for (const f of CASE_SHEET_FIELDS) {
      expect(fullSheet).toHaveProperty(f.key);
    }
  });
});

test.describe("buildCaseSheetSchema", () => {
  test("accepts a full valid sheet unchanged", () => {
    const r = schema.safeParse(fullSheet);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toEqual(fullSheet);
  });

  test("accepts an empty sheet", () => {
    const r = schema.safeParse({});
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toEqual({});
  });

  test("treats empty strings and null as not answered", () => {
    const r = schema.safeParse({
      clientName: "   ",
      leadSource: "",
      email: null,
      quotedPrice: "",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toEqual({});
  });

  test("drops unknown keys", () => {
    const r = schema.safeParse({
      clientName: "Asha",
      __proto_polluter: "x",
      organizationId: "other-org",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toEqual({ clientName: "Asha" });
  });

  test("trims text and caps its length", () => {
    const trimmed = schema.safeParse({ clientName: "  Asha  " });
    expect(trimmed.success && trimmed.data.clientName).toBe("Asha");
    expect(schema.safeParse({ clientName: "a".repeat(201) }).success).toBe(
      false,
    );
    expect(schema.safeParse({ contactReason: "a".repeat(2001) }).success).toBe(
      false,
    );
  });

  test("rejects a select value outside the options", () => {
    expect(schema.safeParse({ leadSource: "Billboard" }).success).toBe(false);
    expect(schema.safeParse({ paymentStatus: "paid" }).success).toBe(false);
    expect(schema.safeParse({ leadSource: "Referral" }).success).toBe(true);
  });

  test("rejects a bad email", () => {
    expect(schema.safeParse({ email: "not-an-email" }).success).toBe(false);
    expect(schema.safeParse({ email: "a@b" }).success).toBe(false);
    expect(schema.safeParse({ email: "a@b.co" }).success).toBe(true);
  });

  test("rejects a bad url and non-http schemes", () => {
    expect(schema.safeParse({ recordingLink: "not a url" }).success).toBe(
      false,
    );
    expect(
      schema.safeParse({ recordingLink: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ recordingLink: "https://meet.example.com/x" }).success,
    ).toBe(true);
  });

  test("validates dates as real YYYY-MM-DD values", () => {
    expect(schema.safeParse({ callDate: "2026-10-15" }).success).toBe(true);
    expect(schema.safeParse({ callDate: "15/10/2026" }).success).toBe(false);
    expect(schema.safeParse({ callDate: "2026-02-30" }).success).toBe(false);
    expect(schema.safeParse({ callDate: "2026-13-01" }).success).toBe(false);
  });

  test("validates phone numbers loosely", () => {
    expect(schema.safeParse({ phone: "+91 98765 43210" }).success).toBe(true);
    expect(schema.safeParse({ phone: "call me" }).success).toBe(false);
    expect(schema.safeParse({ phone: "12" }).success).toBe(false);
  });

  test("rejects a negative or non-numeric price", () => {
    expect(schema.safeParse({ quotedPrice: -1 }).success).toBe(false);
    expect(schema.safeParse({ quotedPrice: "-5" }).success).toBe(false);
    expect(schema.safeParse({ quotedPrice: "abc" }).success).toBe(false);
    expect(schema.safeParse({ finalPrice: "12abc" }).success).toBe(false);
    expect(schema.safeParse({ finalPrice: NaN }).success).toBe(false);
    expect(schema.safeParse({ finalPrice: Infinity }).success).toBe(false);
    expect(schema.safeParse({ quotedPrice: 1e9 }).success).toBe(false);
    expect(schema.safeParse({ quotedPrice: { amount: 5 } }).success).toBe(
      false,
    );
  });

  test("accepts numeric prices, including numeric strings, as numbers", () => {
    const a = schema.safeParse({ quotedPrice: 0, finalPrice: 49999.5 });
    expect(a.success && a.data).toEqual({ quotedPrice: 0, finalPrice: 49999.5 });
    const b = schema.safeParse({ quotedPrice: "75000" });
    expect(b.success && b.data.quotedPrice).toBe(75000);
  });

  test("keeps the agency follow-up answer only when the previous answer is Yes", () => {
    const yes = schema.safeParse({
      workedWithAgency: "Yes",
      switchReason: "Poor communication",
    });
    expect(yes.success && yes.data.switchReason).toBe("Poor communication");

    const no = schema.safeParse({
      workedWithAgency: "No",
      switchReason: "stale answer",
    });
    expect(no.success).toBe(true);
    if (no.success) expect(no.data).toEqual({ workedWithAgency: "No" });

    const unanswered = schema.safeParse({ switchReason: "orphan" });
    expect(unanswered.success && unanswered.data).toEqual({});
  });
});

test.describe("showIf", () => {
  const switchField = CASE_SHEET_FIELDS.find((f) => f.key === "switchReason")!;

  test("is only visible when workedWithAgency is Yes", () => {
    expect(isFieldVisible(switchField, { workedWithAgency: "Yes" })).toBe(true);
    expect(isFieldVisible(switchField, { workedWithAgency: "No" })).toBe(false);
    expect(isFieldVisible(switchField, {})).toBe(false);
    expect(isFieldVisible(switchField, null)).toBe(false);
  });

  test("fields without showIf are always visible", () => {
    const f = CASE_SHEET_FIELDS.find((x) => x.key === "clientName")!;
    expect(isFieldVisible(f, {})).toBe(true);
  });
});

test.describe("countAnswered", () => {
  test("counts nothing for an empty or missing sheet", () => {
    expect(countAnswered({})).toBe(0);
    expect(countAnswered(null)).toBe(0);
    expect(countAnswered(undefined)).toBe(0);
  });

  test("counts non-empty answers and ignores blanks", () => {
    expect(
      countAnswered({ clientName: "Asha", brandName: "  ", quotedPrice: 0 }),
    ).toBe(2);
  });

  test("totals exclude the hidden follow-up field", () => {
    const all = CASE_SHEET_FIELDS.length;
    expect(countVisibleFields({})).toBe(all - 1);
    expect(countVisibleFields({ workedWithAgency: "No" })).toBe(all - 1);
    expect(countVisibleFields({ workedWithAgency: "Yes" })).toBe(all);
  });

  test("does not count a hidden answer", () => {
    expect(
      countAnswered({ workedWithAgency: "No", switchReason: "stale" }),
    ).toBe(1);
    expect(
      countAnswered({ workedWithAgency: "Yes", switchReason: "reason" }),
    ).toBe(2);
  });

  test("a full sheet is complete", () => {
    expect(countAnswered(fullSheet)).toBe(CASE_SHEET_FIELDS.length);
    expect(countVisibleFields(fullSheet)).toBe(CASE_SHEET_FIELDS.length);
  });
});

test.describe("normalizeStoredData", () => {
  test("keeps only known keys with string or finite number values", () => {
    expect(
      normalizeStoredData({
        clientName: "Asha",
        quotedPrice: 10,
        finalPrice: NaN,
        email: { x: 1 },
        junk: "x",
      }),
    ).toEqual({ clientName: "Asha", quotedPrice: 10 });
    expect(normalizeStoredData(null)).toEqual({});
    expect(normalizeStoredData([1, 2])).toEqual({});
  });
});
