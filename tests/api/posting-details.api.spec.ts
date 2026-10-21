/**
 * Posting details the social media manager records for a post (SRD stage 10: scheduled
 * date, time, platform, caption, hashtags, thumbnail). No live-URL field by product decision.
 * - Validation helpers are pure unit tests (no server, no DB):
 *     src/lib/posting-details/constants.ts
 * - The HTTP checks only hit the auth guards (no session => 401, nothing is read or written).
 */
import { test, expect } from "@playwright/test";
import {
  MAX_CAPTION_LENGTH,
  MAX_HASHTAGS,
  POSTING_PLATFORMS,
  getPostingPlatformLabel,
  isValidTime,
  normalizeHashtags,
  updatePostingDetailsSchema,
} from "../../src/lib/posting-details/constants";

const BASE = process.env.BASE_URL || "http://localhost:3001";

test.describe("normalizeHashtags", () => {
  test("adds the # prefix and joins with single spaces", () => {
    expect(normalizeHashtags("reels branding")).toEqual({ value: "#reels #branding" });
    expect(normalizeHashtags("#reels, #branding\n#growth")).toEqual({
      value: "#reels #branding #growth",
    });
  });

  test("drops duplicates regardless of case", () => {
    expect(normalizeHashtags("#Reels #reels reels")).toEqual({ value: "#Reels" });
  });

  test("treats blank input as no hashtags", () => {
    expect(normalizeHashtags("")).toEqual({ value: null });
    expect(normalizeHashtags("  , \n ")).toEqual({ value: null });
    expect(normalizeHashtags("# ##")).toEqual({ value: null });
  });

  test("accepts non-latin tags", () => {
    expect(normalizeHashtags("#வணக்கம் #रील")).toEqual({
      value: "#வணக்கம் #रील",
    });
  });

  test("rejects tags with punctuation and tags that are too long", () => {
    expect("error" in normalizeHashtags("#ok #bad-tag")).toBe(true);
    expect("error" in normalizeHashtags("#a!")).toBe(true);
    expect("error" in normalizeHashtags("#" + "a".repeat(101))).toBe(true);
  });

  test("caps the number of hashtags", () => {
    const tags = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`).join(" ");
    expect("error" in normalizeHashtags(tags(MAX_HASHTAGS))).toBe(false);
    expect("error" in normalizeHashtags(tags(MAX_HASHTAGS + 1))).toBe(true);
  });
});

test.describe("isValidTime", () => {
  test("accepts 24-hour HH:mm", () => {
    for (const t of ["00:00", "09:30", "18:05", "23:59"]) expect(isValidTime(t)).toBe(true);
  });

  test("rejects everything else", () => {
    for (const t of ["24:00", "9:30", "18:60", "18:5", "6pm", "18:30:00", ""]) {
      expect(isValidTime(t)).toBe(false);
    }
  });
});

test.describe("updatePostingDetailsSchema", () => {
  test("accepts a full valid update and normalizes hashtags", () => {
    const r = updatePostingDetailsSchema.safeParse({
      platform: "instagram",
      scheduledTime: "18:30",
      caption: "  New reel is live  ",
      hashtags: "reels, #growth",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).toEqual({
        platform: "instagram",
        scheduledTime: "18:30",
        caption: "New reel is live",
        hashtags: "#reels #growth",
      });
    }
  });

  test("accepts a partial update, leaving the other fields undefined", () => {
    const r = updatePostingDetailsSchema.safeParse({ caption: "Only this" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.caption).toBe("Only this");
      expect(r.data.platform).toBeUndefined();
      expect(r.data.hashtags).toBeUndefined();
    }
  });

  test("null and empty values clear a field", () => {
    const r = updatePostingDetailsSchema.safeParse({
      platform: "",
      scheduledTime: null,
      caption: "   ",
      hashtags: "",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).toEqual({ platform: null, scheduledTime: null, caption: null, hashtags: null });
    }
  });

  test("rejects an empty update", () => {
    expect(updatePostingDetailsSchema.safeParse({}).success).toBe(false);
    expect(updatePostingDetailsSchema.safeParse({ unknown: "x" }).success).toBe(false);
  });

  test("rejects an unknown platform, a bad time, a bad hashtag and an over-long caption", () => {
    expect(updatePostingDetailsSchema.safeParse({ platform: "myspace" }).success).toBe(false);
    expect(updatePostingDetailsSchema.safeParse({ scheduledTime: "25:00" }).success).toBe(false);
    expect(updatePostingDetailsSchema.safeParse({ hashtags: "#bad-tag" }).success).toBe(false);
    expect(
      updatePostingDetailsSchema.safeParse({ caption: "a".repeat(MAX_CAPTION_LENGTH + 1) }).success,
    ).toBe(false);
    expect(
      updatePostingDetailsSchema.safeParse({ caption: "a".repeat(MAX_CAPTION_LENGTH) }).success,
    ).toBe(true);
  });

  test("rejects non-string values", () => {
    expect(updatePostingDetailsSchema.safeParse({ caption: 5 }).success).toBe(false);
    expect(updatePostingDetailsSchema.safeParse({ hashtags: ["#a"] }).success).toBe(false);
  });

  test("never lets the client set the live URL, the thumbnail id or ownership", () => {
    const r = updatePostingDetailsSchema.safeParse({
      caption: "x",
      link: "https://instagram.com/p/abc",
      thumbnailAssetId: "someone-elses-asset",
      clientId: "other-client",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(Object.keys(r.data)).toEqual(["caption"]);
  });
});

test.describe("platform list", () => {
  test("has unique values and labels", () => {
    const values = POSTING_PLATFORMS.map((p) => p.value);
    expect(new Set(values).size).toBe(values.length);
    expect(getPostingPlatformLabel("instagram")).toBe("Instagram");
    expect(getPostingPlatformLabel(null)).toBe("");
    expect(getPostingPlatformLabel("legacy")).toBe("legacy");
  });
});

test.describe("posting details endpoints stay behind auth", () => {
  test("GET and PATCH details return 401 without a session", async ({ request }) => {
    const url = `${BASE}/api/posting-records/non-existent-id/details`;
    expect((await request.get(url)).status()).toBe(401);
    expect((await request.patch(url, { data: { caption: "x" } })).status()).toBe(401);
  });

  test("thumbnail upload and delete return 401 without a session", async ({ request }) => {
    const url = `${BASE}/api/posting-records/non-existent-id/thumbnail`;
    expect((await request.post(url)).status()).toBe(401);
    expect((await request.delete(url)).status()).toBe(401);
  });
});
