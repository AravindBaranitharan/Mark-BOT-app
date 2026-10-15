// Shared by API routes and client components - keep free of Node-only imports.
import { z } from "zod";

// Clients don't use the platform: staff record when something was shared and how the client answered.

export const FEEDBACK_SUBJECT_TYPES = ["topic", "script", "reel"] as const;
export type FeedbackSubjectType = (typeof FEEDBACK_SUBJECT_TYPES)[number];

export const FEEDBACK_SUBJECT_LABELS: Record<FeedbackSubjectType, string> = {
  topic: "Topic",
  script: "Script",
  reel: "Reel",
};

export const FEEDBACK_CHANNELS = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "call", label: "Phone call" },
  { value: "meeting", label: "Meeting" },
  { value: "other", label: "Other" },
] as const;

export type FeedbackChannel = (typeof FEEDBACK_CHANNELS)[number]["value"];

export const FEEDBACK_CHANNEL_VALUES = FEEDBACK_CHANNELS.map((c) => c.value) as [
  FeedbackChannel,
  ...FeedbackChannel[],
];

export const FEEDBACK_RESPONSES = [
  { value: "pending", label: "Awaiting response", badge: "bg-gray-100 text-gray-700" },
  { value: "approved", label: "Approved", badge: "bg-green-100 text-green-800" },
  {
    value: "changes_requested",
    label: "Changes requested",
    badge: "bg-amber-100 text-amber-800",
  },
  { value: "no_response", label: "No response", badge: "bg-red-100 text-red-800" },
] as const;

export type FeedbackResponse = (typeof FEEDBACK_RESPONSES)[number]["value"];

export const FEEDBACK_RESPONSE_VALUES = FEEDBACK_RESPONSES.map((r) => r.value) as [
  FeedbackResponse,
  ...FeedbackResponse[],
];

export function getFeedbackResponse(value: string | null | undefined) {
  return FEEDBACK_RESPONSES.find((r) => r.value === value) ?? FEEDBACK_RESPONSES[0];
}

export function getFeedbackChannelLabel(value: string | null | undefined): string {
  if (!value) return "";
  return FEEDBACK_CHANNELS.find((c) => c.value === value)?.label ?? value;
}

export const MAX_FEEDBACK_NOTES = 5000;

// A date from the browser: ISO string or "YYYY-MM-DD"
const dateInput = z
  .string()
  .trim()
  .refine((v) => v !== "" && !Number.isNaN(new Date(v).getTime()), "Invalid date")
  .transform((v) => new Date(v));

/** Log that something was shared with the client. */
export const createFeedbackSchema = z.object({
  subjectType: z.enum(FEEDBACK_SUBJECT_TYPES),
  subjectId: z.string().trim().min(1, "Subject is required"),
  sharedAt: dateInput.optional(),
  channel: z.enum(FEEDBACK_CHANNEL_VALUES).optional().nullable(),
});

/** Record how the client answered. Changes requested must say what to change. */
export const recordResponseSchema = z
  .object({
    response: z.enum(FEEDBACK_RESPONSE_VALUES),
    respondedAt: dateInput.optional(),
    notes: z.string().trim().max(MAX_FEEDBACK_NOTES).optional().nullable(),
  })
  .refine((v) => v.response !== "changes_requested" || !!v.notes?.trim(), {
    message: "Notes are required when the client requested changes",
    path: ["notes"],
  });

/** Query string filters for the list endpoint. */
export const listFeedbackQuerySchema = z.object({
  subjectType: z.enum(FEEDBACK_SUBJECT_TYPES).optional(),
  subjectId: z.string().trim().min(1).optional(),
});

export type CreateFeedbackInput = z.infer<typeof createFeedbackSchema>;
export type RecordResponseInput = z.infer<typeof recordResponseSchema>;

/** A feedback record as returned by the API. */
export interface ClientFeedbackRow {
  id: string;
  clientId: string;
  subjectType: FeedbackSubjectType;
  subjectId: string;
  sharedAt: string | null;
  channel: string | null;
  response: FeedbackResponse;
  respondedAt: string | null;
  notes: string | null;
  createdAt: string;
  sharedBy: { id: string; name: string | null; email: string } | null;
  recordedBy: { id: string; name: string | null; email: string } | null;
}
