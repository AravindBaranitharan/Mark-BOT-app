/**
 * Sales Case Sheet definition (from the company's SRD).
 *
 * The answers are stored as a JSON object keyed by `CaseSheetField.key`
 * (see the ClientCaseSheet model), so questions can be added, renamed or
 * reordered here without a database migration. Never reuse a key for a
 * different question: old answers are stored under it.
 *
 * This file is imported by both server and client code: no Node-only imports.
 */
import { z } from "zod";

export type CaseSheetFieldType =
  | "text"
  | "textarea"
  | "date"
  | "select"
  | "email"
  | "phone"
  | "url"
  | "number";

export type CaseSheetValue = string | number;
export type CaseSheetData = Record<string, CaseSheetValue>;

export interface CaseSheetField {
  /** Stable storage key. */
  key: string;
  label: string;
  type: CaseSheetFieldType;
  /** Allowed values for `select` fields. */
  options?: readonly string[];
  /** Only shown (and kept) when another field has the given value. */
  showIf?: { key: string; equals: string };
  /** Max characters for text-like fields. Defaults per type, see DEFAULT_MAX_LENGTH. */
  maxLength?: number;
  placeholder?: string;
  /** Show the stored value as one clickable link per line (read-only view). */
  linkify?: boolean;
  /** Currency prefix for `number` fields. */
  prefix?: string;
}

export interface CaseSheetSection {
  id: string;
  title: string;
  description?: string;
  fields: readonly CaseSheetField[];
}

const SHORT = 200;
const LONG = 2000;

export const DEFAULT_MAX_LENGTH: Record<CaseSheetFieldType, number> = {
  text: SHORT,
  textarea: LONG,
  date: 10,
  select: 100,
  email: 254,
  phone: 30,
  url: 2048,
  number: 12,
};

export const CASE_SHEET_SECTIONS: readonly CaseSheetSection[] = [
  {
    id: "lead",
    title: "Lead details",
    fields: [
      { key: "enquiryDate", label: "Date of enquiry", type: "date" },
      {
        key: "leadSource",
        label: "Lead source",
        type: "select",
        options: ["Instagram", "Referral", "Website", "LinkedIn", "Other"],
      },
      { key: "clientName", label: "Client name", type: "text" },
      { key: "brandName", label: "Business / Brand name", type: "text" },
      {
        key: "industry",
        label: "Industry / Business type",
        type: "text",
      },
      { key: "phone", label: "Phone number", type: "phone" },
      { key: "email", label: "Email address", type: "email" },
      {
        key: "onlineLinks",
        label: "Instagram / Website / LinkedIn links",
        type: "textarea",
        placeholder: "One link per line",
        linkify: true,
      },
      {
        key: "salesPerson",
        label: "Sales person responsible",
        type: "text",
      },
    ],
  },
  {
    id: "discovery",
    title: "Discovery",
    fields: [
      {
        key: "contactReason",
        label: "Why did the client contact Wynza?",
        type: "textarea",
      },
      {
        key: "mainProblem",
        label: "What is their main business problem?",
        type: "textarea",
      },
      {
        key: "serviceWanted",
        label: "What service are they looking for?",
        type: "select",
        options: [
          "Personal Branding",
          "Social Media Management",
          "Content Creation",
          "Website Development",
          "Digital Marketing",
          "Other",
        ],
      },
      {
        key: "primaryGoal",
        label: "What is their primary goal?",
        type: "select",
        options: [
          "Brand awareness",
          "Leads",
          "Sales",
          "Authority",
          "Online presence",
          "Other",
        ],
      },
      {
        key: "targetAudience",
        label: "Who is their target audience?",
        type: "textarea",
      },
      {
        key: "expectedResults",
        label: "What results do they expect from Wynza?",
        type: "textarea",
      },
      {
        key: "expectedTimeline",
        label: "What is their expected timeline?",
        type: "text",
      },
      {
        key: "finalDecisionMaker",
        label: "Are they the final decision-maker?",
        type: "select",
        options: ["Yes", "No", "Shared decision"],
      },
    ],
  },
  {
    id: "qualification",
    title: "Qualification",
    fields: [
      {
        key: "businessStage",
        label: "Business stage",
        type: "select",
        options: ["New", "Growing", "Established"],
      },
      {
        key: "onlinePresence",
        label: "Current online presence",
        type: "select",
        options: ["No presence", "Basic", "Active"],
      },
      {
        key: "existingTeam",
        label: "Do they have an existing marketing or content team?",
        type: "select",
        options: ["Yes", "No", "Freelancers"],
      },
      {
        key: "workedWithAgency",
        label: "Have they worked with another agency before?",
        type: "select",
        options: ["Yes", "No"],
      },
      {
        key: "switchReason",
        label: "If yes, why are they switching?",
        type: "textarea",
        showIf: { key: "workedWithAgency", equals: "Yes" },
      },
      {
        key: "monthlyBudget",
        label: "What is their approximate monthly budget for this service?",
        type: "text",
      },
      {
        key: "constraints",
        label: "Any specific expectations or constraints?",
        type: "textarea",
      },
    ],
  },
  {
    id: "call",
    title: "Call details",
    fields: [
      { key: "callDate", label: "Call date", type: "date" },
      {
        key: "callHandledBy",
        label: "BD person who handled the call",
        type: "text",
      },
      {
        key: "challengesDiscussed",
        label: "Main challenges discussed",
        type: "textarea",
      },
      {
        key: "clientExpectations",
        label: "Client's expectations",
        type: "textarea",
      },
      {
        key: "actualRequirement",
        label: "Our understanding of the actual requirement",
        type: "textarea",
      },
      {
        key: "objections",
        label: "Client's concerns or objections",
        type: "textarea",
      },
      { key: "nextFollowUpDate", label: "Next follow-up date", type: "date" },
      {
        key: "recordingLink",
        label: "Sales call recording / meeting link",
        type: "url",
        linkify: true,
      },
    ],
  },
  {
    id: "proposal",
    title: "Proposal and payment",
    fields: [
      { key: "serviceProposed", label: "Service proposed", type: "text" },
      {
        key: "scopeOfWork",
        label: "Scope of work offered",
        type: "textarea",
      },
      {
        key: "deliverables",
        label:
          "Deliverables and quantity (e.g. videos, posts, pages, website features)",
        type: "textarea",
      },
      { key: "proposedTimeline", label: "Proposed timeline", type: "text" },
      {
        key: "quotedPrice",
        label: "Quoted price (INR)",
        type: "number",
        prefix: "₹",
      },
      {
        key: "paymentStructure",
        label: "Payment structure",
        type: "select",
        options: ["Full payment", "Monthly", "Milestone-based"],
      },
      {
        key: "finalPrice",
        label: "Final agreed price (INR)",
        type: "number",
        prefix: "₹",
      },
      {
        key: "paymentStatus",
        label: "Payment status",
        type: "select",
        options: ["Pending", "Partially paid", "Paid"],
      },
      // The SRD lists no options for these two, so they are free text.
      { key: "invoiceStatus", label: "Invoice status", type: "text" },
      { key: "agreementStatus", label: "Agreement status", type: "text" },
    ],
  },
];

export const CASE_SHEET_FIELDS: readonly CaseSheetField[] =
  CASE_SHEET_SECTIONS.flatMap((s) => s.fields);

export const MAX_NUMBER_VALUE = 1e9;

// ---------------------------------------------------------------------------
// Value helpers
// ---------------------------------------------------------------------------

export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  return false;
}

/** Whether `field` applies given the current answers. */
export function isFieldVisible(
  field: CaseSheetField,
  data: Record<string, unknown> | null | undefined,
): boolean {
  if (!field.showIf) return true;
  return data?.[field.showIf.key] === field.showIf.equals;
}

export function getVisibleFields(
  data: Record<string, unknown> | null | undefined,
): CaseSheetField[] {
  return CASE_SHEET_FIELDS.filter((f) => isFieldVisible(f, data));
}

/** Number of visible fields that have an answer. */
export function countAnswered(
  data: Record<string, unknown> | null | undefined,
): number {
  return getVisibleFields(data).filter((f) => !isEmptyValue(data?.[f.key]))
    .length;
}

/** Number of fields currently visible (the "y" in "x of y answered"). */
export function countVisibleFields(
  data: Record<string, unknown> | null | undefined,
): number {
  return getVisibleFields(data).length;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[0-9+\-().\s/,]+$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DECIMAL_RE = /^\d+(\.\d{1,2})?$/;

function isValidDateString(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d
  );
}

/** Only http(s) links are accepted or rendered as an href. */
export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

function buildFieldSchema(field: CaseSheetField): z.ZodType {
  const label = field.label;
  let schema: z.ZodType;

  if (field.type === "number") {
    schema = z
      .union([z.number(), z.string()])
      .transform((input, ctx): CaseSheetValue => {
        let v: number;
        if (typeof input === "string") {
          const s = input.trim();
          if (s === "") return "";
          if (!DECIMAL_RE.test(s)) {
            ctx.addIssue({
              code: "custom",
              message: `${label} must be a number`,
            });
            return z.NEVER;
          }
          v = Number(s);
        } else {
          v = input;
        }
        if (!Number.isFinite(v) || v < 0 || v >= MAX_NUMBER_VALUE) {
          ctx.addIssue({
            code: "custom",
            message: `${label} must be a number between 0 and ${MAX_NUMBER_VALUE.toLocaleString("en-US")}`,
          });
          return z.NEVER;
        }
        return v;
      });
  } else {
    const max = field.maxLength ?? DEFAULT_MAX_LENGTH[field.type];
    schema = z
      .string()
      .trim()
      .max(max, `${label} must be at most ${max} characters`)
      .superRefine((s, ctx) => {
        if (s === "") return;
        let ok = true;
        let message = "";
        switch (field.type) {
          case "select":
            ok = !!field.options?.includes(s);
            message = `${label} must be one of the listed options`;
            break;
          case "email":
            ok = EMAIL_RE.test(s);
            message = `${label} must be a valid email address`;
            break;
          case "url":
            ok = isHttpUrl(s);
            message = `${label} must be a valid http(s) link`;
            break;
          case "date":
            ok = isValidDateString(s);
            message = `${label} must be a date (YYYY-MM-DD)`;
            break;
          case "phone":
            ok = PHONE_RE.test(s) && s.replace(/\D/g, "").length >= 5;
            message = `${label} must be a valid phone number`;
            break;
        }
        if (!ok) ctx.addIssue({ code: "custom", message });
      });
  }

  // null is treated like "not answered"
  return z.preprocess((v) => (v === null ? "" : v), schema.optional());
}

/**
 * Remove empty answers and answers to fields that are currently hidden by
 * `showIf`, so the stored object only holds meaningful values.
 */
export function pruneCaseSheet(data: Record<string, unknown>): CaseSheetData {
  const out: CaseSheetData = {};
  for (const field of CASE_SHEET_FIELDS) {
    const value = data[field.key];
    if (isEmptyValue(value)) continue;
    if (!isFieldVisible(field, data)) continue;
    out[field.key] = value as CaseSheetValue;
  }
  return out;
}

/**
 * Zod schema for a case sheet payload. Every field is optional so the sheet
 * can be filled in progressively; unknown keys are dropped; empty and hidden
 * answers are pruned from the result.
 */
export function buildCaseSheetSchema() {
  const shape: Record<string, z.ZodType> = {};
  for (const field of CASE_SHEET_FIELDS) {
    shape[field.key] = buildFieldSchema(field);
  }
  return z
    .object(shape)
    .transform((parsed) => pruneCaseSheet(parsed as Record<string, unknown>));
}

/**
 * Coerce whatever is stored in the JSON column into a plain answers object
 * (guards against hand-edited or legacy rows).
 */
export function normalizeStoredData(raw: unknown): CaseSheetData {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: CaseSheetData = {};
  for (const field of CASE_SHEET_FIELDS) {
    const v = (raw as Record<string, unknown>)[field.key];
    if (
      typeof v === "string" ||
      (typeof v === "number" && Number.isFinite(v))
    ) {
      out[field.key] = v;
    }
  }
  return out;
}
