// Shared by API routes and client components - keep free of Node-only imports.
import { z } from "zod";

// SRD stage 10 (Posting): the social media manager "prepares the required caption, hashtags,
// thumbnail, platform-specific assets and posting schedule" and the ERP records "the scheduled
// date, time, platform, caption, hashtags, and thumbnail". The scheduled date is the posting
// record's own `scheduledDate`. No live-post URL is stored (product decision): the uploaded
// reel video is the deliverable.

export const POSTING_PLATFORMS = [
  { value: "instagram", label: "Instagram" },
  { value: "youtube", label: "YouTube" },
  { value: "facebook", label: "Facebook" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "tiktok", label: "TikTok" },
  { value: "x", label: "X (Twitter)" },
  { value: "other", label: "Other" },
] as const;

export type PostingPlatform = (typeof POSTING_PLATFORMS)[number]["value"];

export const POSTING_PLATFORM_VALUES = POSTING_PLATFORMS.map((p) => p.value) as [
  PostingPlatform,
  ...PostingPlatform[],
];

export function getPostingPlatformLabel(value: string | null | undefined): string {
  if (!value) return "";
  return POSTING_PLATFORMS.find((p) => p.value === value)?.label ?? value;
}

export const MAX_CAPTION_LENGTH = 5000;
export const MAX_HASHTAGS = 30;
const MAX_HASHTAG_LENGTH = 100;

/** A hashtag body: letters, combining marks (Indic vowel signs), digits and underscores in any script. */
const HASHTAG_BODY = /^[\p{L}\p{M}\p{N}_]+$/u;

/**
 * Clean a hashtag list typed by a person: tags may be separated by spaces, commas or new
 * lines, and may or may not start with "#". Returns the canonical "#a #b" string, or
 * `{ error }` when something is not a valid tag or there are too many.
 * Duplicates (case-insensitive) are dropped.
 */
export function normalizeHashtags(raw: string): { value: string | null } | { error: string } {
  const tokens = raw
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, ""))
    .filter((t) => t !== "");
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const token of tokens) {
    if (!HASHTAG_BODY.test(token) || token.length > MAX_HASHTAG_LENGTH) {
      return { error: `"${token.slice(0, 40)}" is not a valid hashtag` };
    }
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(`#${token}`);
  }
  if (tags.length > MAX_HASHTAGS) {
    return { error: `Use at most ${MAX_HASHTAGS} hashtags` };
  }
  return { value: tags.length ? tags.join(" ") : null };
}

/** True for a 24-hour "HH:mm" time. */
export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// Every field is optional, and null / empty clears it. Unknown keys are ignored.
const platform = z
  .union([z.enum(POSTING_PLATFORM_VALUES), z.literal(""), z.null()])
  .transform((v) => (v === "" ? null : v));

const scheduledTime = z
  .union([z.string().trim(), z.null()])
  .refine((v) => v === null || v === "" || isValidTime(v), "Time must be HH:mm (24-hour)")
  .transform((v) => (v === "" ? null : v));

const caption = z
  .union([z.string().trim().max(MAX_CAPTION_LENGTH, `Caption can be at most ${MAX_CAPTION_LENGTH} characters`), z.null()])
  .transform((v) => (v === "" ? null : v));

const hashtags = z
  .union([z.string(), z.null()])
  .transform((v, ctx) => {
    if (v === null) return null;
    const result = normalizeHashtags(v);
    if ("error" in result) {
      ctx.addIssue({ code: "custom", message: result.error });
      return z.NEVER;
    }
    return result.value;
  });

export const updatePostingDetailsSchema = z
  .object({
    platform: platform.optional(),
    scheduledTime: scheduledTime.optional(),
    caption: caption.optional(),
    hashtags: hashtags.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: "Nothing to update",
  });

export type UpdatePostingDetailsInput = z.infer<typeof updatePostingDetailsSchema>;

/** The shape the details endpoint returns and the posting dialog renders. */
export interface PostingDetailsDto {
  recordId: string;
  status: string;
  scheduledDate: string; // ISO
  platform: string | null;
  scheduledTime: string | null;
  caption: string | null;
  hashtags: string | null;
  thumbnail: { id: string; name: string; downloadUrl: string } | null;
}
