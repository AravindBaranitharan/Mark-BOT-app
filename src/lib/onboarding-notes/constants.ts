// Shared by API routes and client components - keep free of Node-only imports.
import { z } from "zod";

// SRD stage 2 (Client Onboarding Call): "Record the onboarding meeting date and notes."
// A client can have several entries: follow-up onboarding calls are logged as further notes.

export const MAX_ONBOARDING_NOTES = 5000;

/** True for a real calendar date written as YYYY-MM-DD (rejects 2026-02-30 and the like). */
export function isValidYmd(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d
  );
}

/** "YYYY-MM-DD" -> that calendar day at UTC midnight (what a `@db.Date` column stores). */
export function ymdToDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/** The calendar day of a `@db.Date` value, as "YYYY-MM-DD". */
export function dateToYmd(value: Date): string {
  return value.toISOString().slice(0, 10);
}

const meetingDate = z
  .string({ message: "Meeting date is required" })
  .trim()
  .refine(isValidYmd, "Meeting date must be a real date in YYYY-MM-DD format");

const notes = z
  .string({ message: "Notes are required" })
  .trim()
  .min(1, "Notes are required")
  .max(MAX_ONBOARDING_NOTES, `Notes can be at most ${MAX_ONBOARDING_NOTES} characters`);

export const createOnboardingNoteSchema = z.object({ meetingDate, notes });

export const updateOnboardingNoteSchema = z
  .object({ meetingDate: meetingDate.optional(), notes: notes.optional() })
  .refine((v) => v.meetingDate !== undefined || v.notes !== undefined, {
    message: "Nothing to update",
  });

export type CreateOnboardingNoteInput = z.infer<typeof createOnboardingNoteSchema>;
export type UpdateOnboardingNoteInput = z.infer<typeof updateOnboardingNoteSchema>;

/** The shape the API returns and the UI renders. */
export interface OnboardingNoteDto {
  id: string;
  meetingDate: string; // YYYY-MM-DD
  notes: string;
  createdBy: { id: string; name: string | null } | null;
  updatedBy: { id: string; name: string | null } | null;
  createdAt: string;
  updatedAt: string;
}
