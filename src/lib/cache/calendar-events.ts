import {
  getCache,
  setCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { logger } from "@/lib/logger";

function key(start: string, end: string): string {
  return `calendar:events:${start}:${end}`;
}

/**
 * Get cached calendar events for a date range.
 */
export async function getCachedCalendarEvents(
  start: string,
  end: string,
): Promise<any[] | null> {
  if (!start || !end) return null;
  return getCache<any[]>(key(start, end));
}

/**
 * Cache calendar events for a date range.
 */
export async function setCachedCalendarEvents(
  start: string,
  end: string,
  events: any[],
): Promise<void> {
  if (!start || !end) return;
  await setCache(key(start, end), events, CACHE_TTL.CALENDAR_EVENTS);
}

/**
 * Invalidate all calendar event caches (call when events are created/updated/deleted).
 */
export async function invalidateCalendarEventsCache(): Promise<void> {
  try {
    await deleteCacheByPattern("calendar:events:*");
  } catch (error) {
    logger.error("Failed to invalidate calendar events cache:", error);
  }
}
