import { getCache, setCache, deleteCacheByPattern, CACHE_TTL } from "./index";

import { logger } from "@/lib/logger";
function listKey(
  userId: string,
  startDate: string,
  endDate: string,
  allUsers?: boolean,
  calendarOnly?: boolean,
): string {
  return `attendance:list:${userId}:${startDate}:${endDate}:${allUsers ?? false}:${calendarOnly ?? false}`;
}

function statsKey(userId: string, startDate: string, endDate: string): string {
  return `attendance:stats:${userId}:${startDate}:${endDate}`;
}

/**
 * Get cached attendance list
 */
export async function getCachedAttendanceList(
  userId: string,
  startDate: string,
  endDate: string,
  allUsers?: boolean,
  calendarOnly?: boolean,
): Promise<any[] | null> {
  const key = listKey(userId, startDate, endDate, allUsers, calendarOnly);
  return getCache<any[]>(key);
}

/**
 * Cache attendance list
 */
export async function cacheAttendanceList(
  data: any[],
  userId: string,
  startDate: string,
  endDate: string,
  allUsers?: boolean,
  calendarOnly?: boolean,
): Promise<void> {
  const key = listKey(userId, startDate, endDate, allUsers, calendarOnly);
  await setCache(key, data, CACHE_TTL.ATTENDANCE_MONTH);
}

/**
 * Get cached attendance stats
 */
export async function getCachedAttendanceStats(
  userId: string,
  startDate: string,
  endDate: string,
): Promise<any | null> {
  const key = statsKey(userId, startDate, endDate);
  return getCache(key);
}

/**
 * Cache attendance stats
 */
export async function cacheAttendanceStats(
  data: any,
  userId: string,
  startDate: string,
  endDate: string,
): Promise<void> {
  const key = statsKey(userId, startDate, endDate);
  await setCache(key, data, CACHE_TTL.ATTENDANCE_STATS);
}

/**
 * Invalidate attendance cache for a user and date range (or all)
 */
export async function invalidateAttendanceCache(
  userId?: string,
  startDate?: string,
  endDate?: string,
): Promise<void> {
  try {
    if (userId && startDate && endDate) {
      await deleteCacheByPattern(
        `attendance:*:${userId}:${startDate}:${endDate}*`,
      );
    } else if (userId) {
      await deleteCacheByPattern(`attendance:*:${userId}:*`);
    } else {
      await deleteCacheByPattern("attendance:*");
    }
  } catch (error) {
    logger.error("Failed to invalidate attendance cache:", error);
  }
}
