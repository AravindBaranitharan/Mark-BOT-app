/**
 * Sales leads: stages, validation and access rules (pure unit tests: no server, no DB).
 */
import { test, expect } from "@playwright/test";
import {
  LEAD_STAGES,
  LEAD_STAGE_LABELS,
  OPEN_LEAD_STAGES,
  canAccessLead,
  canConvertLead,
  canUseLeads,
  convertLeadSchema,
  createLeadSchema,
  isLeadStage,
  leadStageLabel,
  updateLeadSchema,
  type LeadCaller,
} from "../../src/lib/leads/constants";

const manager: LeadCaller = { userId: "pm1", isManagement: true, isSales: false };
const sales: LeadCaller = { userId: "s1", isManagement: false, isSales: true };
const otherSales: LeadCaller = { userId: "s2", isManagement: false, isSales: true };
const designer: LeadCaller = { userId: "d1", isManagement: false, isSales: false };

test.describe("lead stages", () => {
  test("follow the light SRD flow with a label each", () => {
    expect([...LEAD_STAGES]).toEqual(["new", "in_discussion", "proposal_sent", "won", "lost"]);
    for (const s of LEAD_STAGES) expect(LEAD_STAGE_LABELS[s]).toBeTruthy();
  });

  test("isLeadStage and leadStageLabel", () => {
    expect(isLeadStage("won")).toBe(true);
    expect(isLeadStage("call_scheduled")).toBe(false);
    expect(isLeadStage(undefined)).toBe(false);
    expect(leadStageLabel("in_discussion")).toBe("In discussion");
    expect(leadStageLabel("legacy_stage")).toBe("legacy_stage");
    expect(leadStageLabel(null)).toBe("New");
  });

  test("open stages exclude won and lost", () => {
    expect([...OPEN_LEAD_STAGES]).toEqual(["new", "in_discussion", "proposal_sent"]);
  });
});

test.describe("lead access", () => {
  const lead = { ownerId: "s1", createdById: "s3" };

  test("management sees every lead", () => {
    expect(canAccessLead(manager, lead)).toBe(true);
    expect(canAccessLead(manager, { ownerId: null, createdById: null })).toBe(true);
  });

  test("a sales person sees the leads they own", () => {
    expect(canAccessLead(sales, lead)).toBe(true);
    expect(canAccessLead(otherSales, lead)).toBe(false);
  });

  test("the creator loses a lead once it has another owner, and keeps an ownerless one", () => {
    expect(canAccessLead({ ...sales, userId: "s3" }, lead)).toBe(false);
    expect(canAccessLead({ ...sales, userId: "s3" }, { ownerId: null, createdById: "s3" })).toBe(true);
    expect(canAccessLead(otherSales, { ownerId: null, createdById: "s3" })).toBe(false);
  });

  test("someone who is neither management nor sales sees nothing", () => {
    expect(canAccessLead(designer, lead)).toBe(false);
    expect(canAccessLead({ ...designer, userId: "s1" }, lead)).toBe(false);
  });

  test("an unowned lead is only visible to management", () => {
    expect(canAccessLead(sales, { ownerId: null, createdById: null })).toBe(false);
  });

  test("canUseLeads", () => {
    expect(canUseLeads(manager)).toBe(true);
    expect(canUseLeads(sales)).toBe(true);
    expect(canUseLeads(designer)).toBe(false);
  });

  test("management and the lead's sales person may convert it, nobody else", () => {
    expect(canConvertLead(manager, lead)).toBe(true);
    expect(canConvertLead(sales, lead)).toBe(true);
    expect(canConvertLead(otherSales, lead)).toBe(false);
    expect(canConvertLead(designer, lead)).toBe(false);
  });
});

test.describe("createLeadSchema", () => {
  test("accepts a minimal lead and trims strings", () => {
    const r = createLeadSchema.safeParse({ name: "  Asha Interiors  " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.name).toBe("Asha Interiors");
  });

  test("blank optional fields become null", () => {
    const r = createLeadSchema.safeParse({
      name: "Asha Interiors",
      contactName: "  ",
      email: "",
      phone: "",
      source: "",
      notes: "",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.contactName).toBeNull();
      expect(r.data.email).toBeNull();
      expect(r.data.phone).toBeNull();
      expect(r.data.source).toBeNull();
      expect(r.data.notes).toBeNull();
    }
  });

  test("rejects a short name, a bad email and a bad phone", () => {
    expect(createLeadSchema.safeParse({ name: "A" }).success).toBe(false);
    expect(createLeadSchema.safeParse({ name: "Asha", email: "not-an-email" }).success).toBe(false);
    expect(createLeadSchema.safeParse({ name: "Asha", phone: "abc" }).success).toBe(false);
    expect(createLeadSchema.safeParse({ name: "Asha", phone: "12" }).success).toBe(false);
  });

  test("accepts a valid email and phone", () => {
    const r = createLeadSchema.safeParse({
      name: "Asha",
      email: "asha@example.com",
      phone: "+91 98765 43210",
    });
    expect(r.success).toBe(true);
  });

  test("enforces length limits", () => {
    expect(createLeadSchema.safeParse({ name: "x".repeat(201) }).success).toBe(false);
    expect(createLeadSchema.safeParse({ name: "Asha", notes: "x".repeat(5001) }).success).toBe(false);
  });

  test("does not take a stage on create", () => {
    const r = createLeadSchema.safeParse({ name: "Asha", stage: "won" });
    expect(r.success).toBe(true);
    if (r.success) expect("stage" in r.data).toBe(false);
  });
});

test.describe("updateLeadSchema", () => {
  test("rejects an empty update", () => {
    expect(updateLeadSchema.safeParse({}).success).toBe(false);
  });

  test("accepts a stage move and rejects an unknown stage", () => {
    expect(updateLeadSchema.safeParse({ stage: "in_discussion" }).success).toBe(true);
    expect(updateLeadSchema.safeParse({ stage: "contacted" }).success).toBe(false);
  });

  test("a lost reason is trimmed and blank clears it", () => {
    const r = updateLeadSchema.safeParse({ stage: "lost", lostReason: "  too expensive " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.lostReason).toBe("too expensive");
    const blank = updateLeadSchema.safeParse({ lostReason: "" });
    expect(blank.success).toBe(true);
    if (blank.success) expect(blank.data.lostReason).toBeNull();
  });

  test("only the sent fields appear in the result", () => {
    const r = updateLeadSchema.safeParse({ notes: "called back" });
    expect(r.success).toBe(true);
    if (r.success) expect(Object.keys(r.data)).toEqual(["notes"]);
  });
});

test.describe("convertLeadSchema", () => {
  test("an empty body is fine", () => {
    expect(convertLeadSchema.safeParse(undefined).success).toBe(true);
    expect(convertLeadSchema.safeParse({}).success).toBe(true);
  });

  test("trims overrides", () => {
    const r = convertLeadSchema.safeParse({ niche: "  Interior design ", projectType: "3-months" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.niche).toBe("Interior design");
  });
});
