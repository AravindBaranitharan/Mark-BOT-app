import { getRedisClient } from "@/lib/pubsub";

import { logger } from "@/lib/logger";
/**
 * Cache utility functions.
 * All Redis connections (cache, pub/sub) go through @/lib/pubsub, which handles
 * REDIS_URL, REDIS_PASSWORD, and REDIS_TLS so NOAUTH and TLS errors are fixed in one place.
 */

export const CACHE_TTL = {
  DASHBOARD_STATS: 120, // 2 minutes
  CLIENT_LIST: 300, // 5 minutes
  TEAM_LIST: 600, // 10 minutes
  SHOOTS_CALENDAR: 300, // 5 minutes
  ACTIVITY_LOGS: 60, // 1 minute
  USER_DATA: 3600, // 1 hour
  USER_TEAMS: 1800, // 30 minutes
  // New TTLs from Redis caching plan
  DEADLINES_LIST: 120, // 2 min
  ATTENDANCE_MONTH: 60, // 1 min
  ATTENDANCE_STATS: 60, // 1 min
  REELS_LIST: 120, // 2 min
  NOTIFICATIONS: 30, // 30 sec
  TEAM_BY_ID: 300, // 5 min
  CLIENT_BY_ID: 120, // 2 min
  MANAGER_CLIENTS: 120, // 2 min
  DESIGNER_CLIENTS: 120, // 2 min
  POSTING_COUNTER: 60, // 1 min
  LEAVE_REQUESTS: 120, // 2 min
  STAFF_LIST: 60, // 1 min – short TTL; invalidated on every staff mutation
  PIPELINE: 60, // 1 min; invalidated when tasks change
  CALENDAR_EVENTS: 120, // 2 min; invalidated when events change
  TOPICS_BY_SHOOT: 120, // 2 min; invalidated when topics change
  TASKS_LIST: 60, // 1 min; invalidated when tasks change
  POSTING_RECORDS_LIST: 60, // 1 min; invalidated when posting records change
  SHOOT_BY_ID: 120, // 2 min; invalidated when shoot or stages change
  USER_SIDEBAR_PREFERENCES: 3600, // 1 hour; invalidated on update/reset
  CLIENT_ACCOUNTS: 120, // 2 min; invalidated when account created/reset
  ASSETS_LIST: 60, // 1 min; invalidated when assets change
} as const;

/** Max time to wait for Redis get before falling through (avoids blocking all APIs when Redis is slow). */
const CACHE_GET_TIMEOUT_MS = 1500;

/**
 * Get cached value. Returns null on error or if Redis takes longer than CACHE_GET_TIMEOUT_MS.
 */
export async function getCache<T>(key: string): Promise<T | null> {
  if (!isCacheAvailable()) return null;
  try {
    const redis = getRedisClient();
    const cached = await Promise.race([
      redis.get(key),
      new Promise<string | null>((_, reject) =>
        setTimeout(() => reject(new Error("Cache get timeout")), CACHE_GET_TIMEOUT_MS),
      ),
    ]);
    if (cached) {
      return JSON.parse(cached) as T;
    }
    return null;
  } catch (error) {
    if ((error as Error)?.message !== "Cache get timeout") {
      logger.error(`Cache get error for key ${key}:`, error);
    }
    return null;
  }
}

/**
 * Set cached value with TTL. Non-blocking: do not await in hot path if possible.
 */
export async function setCache(
  key: string,
  value: any,
  ttl: number = 300,
): Promise<void> {
  if (!isCacheAvailable()) return;
  try {
    const redis = getRedisClient();
    await Promise.race([
      redis.setex(key, ttl, JSON.stringify(value)),
      new Promise<void>((_, reject) =>
        setTimeout(() => reject(new Error("Cache set timeout")), 2000),
      ),
    ]);
  } catch (error) {
    if ((error as Error)?.message !== "Cache set timeout") {
      logger.error(`Cache set error for key ${key}:`, error);
    }
    // Don't throw - allow app to continue without cache
  }
}

/**
 * Delete cached value
 */
export async function deleteCache(key: string): Promise<void> {
  if (!isCacheAvailable()) return;
  try {
    const redis = getRedisClient();
    await redis.del(key);
  } catch (error) {
    logger.error(`Cache delete error for key ${key}:`, error);
  }
}

/**
 * Delete multiple cached values by pattern
 */
export async function deleteCacheByPattern(pattern: string): Promise<void> {
  if (!isCacheAvailable()) return;
  try {
    const redis = getRedisClient();
    const keys = await redis.keys(pattern);
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } catch (error) {
    logger.error(`Cache delete pattern error for ${pattern}:`, error);
  }
}

/**
 * Check if Redis is available
 */
export function isCacheAvailable(): boolean {
  return !!process.env.REDIS_URL;
}
