/**
 * Per-client monthly video target (Client.monthlyVideoTarget).
 * Pure helpers, no imports, safe to share between server and client code.
 */

export const DEFAULT_MONTHLY_VIDEO_TARGET = 15;
export const MIN_MONTHLY_VIDEO_TARGET = 1;
export const MAX_MONTHLY_VIDEO_TARGET = 100;

/** Valid target as a whole number in range, otherwise the default (15). */
export function resolveMonthlyVideoTarget(value: unknown): number {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_MONTHLY_VIDEO_TARGET &&
    value <= MAX_MONTHLY_VIDEO_TARGET
    ? value
    : DEFAULT_MONTHLY_VIDEO_TARGET;
}

/**
 * Live videos after which the PM is asked for the client's next shoot availability: the base
 * count (6), but never more than the client's own monthly target.
 */
export function shootPromptThreshold(base: number, target: unknown): number {
  return Math.max(1, Math.min(base, resolveMonthlyVideoTarget(target)));
}

/**
 * First reel sequence number in 1..capacity that is not already used.
 * Falls back to 1 when every number is taken (callers check the cap first).
 */
export function nextFreeSequenceNumber(
  usedNumbers: number[],
  capacity: number,
): number {
  for (let i = 1; i <= capacity; i++) {
    if (!usedNumbers.includes(i)) return i;
  }
  return 1;
}
