/**
 * Sales leads (Wynza SRD, "Sales Flow"): a sales person pitches a lead, fills in the
 * case sheet, and a won lead is handed to the Project Manager, who turns it into a client.
 *
 * This file is imported by both server and client code: no Node-only imports.
 */
import { z } from "zod";

// Kept light on purpose: sales calls happen outside the app, and their outcome is logged
// afterwards in the case sheet's "Call details" section.
export const LEAD_STAGES = ["new", "in_discussion", "proposal_sent", "won", "lost"] as const;

export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new: "New",
  in_discussion: "In discussion",
  proposal_sent: "Proposal sent",
  won: "Won",
  lost: "Lost",
};

export function isLeadStage(value: unknown): value is LeadStage {
  return typeof value === "string" && (LEAD_STAGES as readonly string[]).includes(value);
}

/** Label for a stored stage; unknown values (hand-edited rows) are shown as stored. */
export function leadStageLabel(stage: string | null | undefined): string {
  if (!stage) return LEAD_STAGE_LABELS.new;
  return isLeadStage(stage) ? LEAD_STAGE_LABELS[stage] : stage;
}

/** Stages that are still being worked (everything before the lead is decided). */
export const OPEN_LEAD_STAGES: readonly LeadStage[] = LEAD_STAGES.filter(
  (s) => s !== "won" && s !== "lost",
);

export const LEAD_SOURCES = [
  "Instagram",
  "Referral",
  "Website",
  "LinkedIn",
  "Cold outreach",
  "Other",
] as const;

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------

export interface LeadCaller {
  userId: string;
  /** Director or Project Manager (see isManagementRole). */
  isManagement: boolean;
  /** Holds the `sales` work function. */
  isSales: boolean;
}

export interface LeadOwnership {
  ownerId?: string | null;
  createdById?: string | null;
}

/** Whether the caller may use the leads module at all. */
export function canUseLeads(caller: Pick<LeadCaller, "isManagement" | "isSales">): boolean {
  return caller.isManagement || caller.isSales;
}

/**
 * Who may turn a lead into a client: Directors and PMs, and the sales person working the lead
 * (the owner or creator). Same visibility rule as canAccessLead.
 */
export function canConvertLead(caller: LeadCaller, lead: LeadOwnership): boolean {
  return canAccessLead(caller, lead);
}

/**
 * Management sees every lead; a sales person sees the leads they own. A lead with no owner
 * (its owner was removed) stays with whoever created it; once a lead has an owner, the
 * creator loses access, so a reassignment really hands the lead over. Anyone else sees none.
 */
export function canAccessLead(caller: LeadCaller, lead: LeadOwnership): boolean {
  if (caller.isManagement) return true;
  if (!caller.isSales) return false;
  if (lead.ownerId) return lead.ownerId === caller.userId;
  return lead.createdById === caller.userId;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[0-9+\-().\s/,]+$/;

/** Trimmed text where blank means "not set" (null). */
function optionalText(label: string, max: number) {
  return z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .transform((s) => (s === "" ? null : s))
    .nullable()
    .optional();
}

const emailField = z
  .string()
  .trim()
  .max(254, "Email must be at most 254 characters")
  .refine((s) => s === "" || EMAIL_RE.test(s), "Email must be a valid email address")
  .transform((s) => (s === "" ? null : s))
  .nullable()
  .optional();

const phoneField = z
  .string()
  .trim()
  .max(30, "Phone must be at most 30 characters")
  .refine(
    (s) => s === "" || (PHONE_RE.test(s) && s.replace(/\D/g, "").length >= 5),
    "Phone must be a valid phone number",
  )
  .transform((s) => (s === "" ? null : s))
  .nullable()
  .optional();

const nameField = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(200, "Name must be at most 200 characters");

const ownerIdField = z.string().trim().min(1).max(100).nullable().optional();

export const createLeadSchema = z.object({
  name: nameField,
  contactName: optionalText("Contact name", 200),
  email: emailField,
  phone: phoneField,
  source: optionalText("Source", 100),
  notes: optionalText("Notes", 5000),
  ownerId: ownerIdField,
});

export const updateLeadSchema = z
  .object({
    name: nameField.optional(),
    contactName: optionalText("Contact name", 200),
    email: emailField,
    phone: phoneField,
    source: optionalText("Source", 100),
    notes: optionalText("Notes", 5000),
    stage: z.enum(LEAD_STAGES).optional(),
    lostReason: optionalText("Lost reason", 1000),
    ownerId: ownerIdField,
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: "Nothing to update",
  });

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;

/**
 * What the convert dialog sends; the rest of the client comes from the lead and its case sheet.
 * `teamId` is only honoured for Directors / PMs: a client onboarded by Sales has no team yet.
 */
export const convertLeadSchema = z
  .object({
    email: z.string().trim().max(254).optional(),
    niche: z.string().trim().max(200).optional(),
    teamId: z.string().trim().max(100).nullable().optional(),
    projectType: z.string().trim().max(50).optional(),
    onboardingDate: z.string().trim().max(30).optional(),
    billingCycle: z.string().trim().max(50).nullable().optional(),
  })
  .default({});

export type ConvertLeadInput = z.infer<typeof convertLeadSchema>;
