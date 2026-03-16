import { getCache, setCache, deleteCacheByPattern, CACHE_TTL } from "./index";
import { logger } from "@/lib/logger";
import { getRedisClient } from "@/lib/pubsub";

/**
 * Stable filter key: sort keys so same params produce same key
 */
function stableFilterKey(filters: Record<string, unknown>): string {
  const sorted = Object.keys(filters)
    .sort()
    .reduce(
      (acc, k) => ({ ...acc, [k]: filters[k] }),
      {} as Record<string, unknown>,
    );
  return Buffer.from(JSON.stringify(sorted)).toString("base64");
}

/**
 * Get cached activity logs (legacy - returns raw logs array)
 */
export async function getCachedLogs(filters: any): Promise<any | null> {
  const cacheKey = `activity-logs:${stableFilterKey(filters)}`;
  return getCache(cacheKey);
}

/**
 * Cache activity logs (legacy)
 */
export async function cacheLogs(filters: any, logs: any[]): Promise<void> {
  const cacheKey = `activity-logs:${stableFilterKey(filters)}`;
  await setCache(cacheKey, logs, CACHE_TTL.ACTIVITY_LOGS);
}

export interface ActivityLogsCachedResponse {
  data: any[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}

/**
 * Get cached activity logs full response (data + pagination). Use for GET when offset=0.
 */
export async function getCachedLogsResponse(
  filters: Record<string, unknown>,
): Promise<ActivityLogsCachedResponse | null> {
  const cacheKey = `activity-logs:response:${stableFilterKey(filters)}`;
  return getCache<ActivityLogsCachedResponse>(cacheKey);
}

/**
 * Cache activity logs full response
 */
export async function cacheLogsResponse(
  filters: Record<string, unknown>,
  response: ActivityLogsCachedResponse,
): Promise<void> {
  const cacheKey = `activity-logs:response:${stableFilterKey(filters)}`;
  await setCache(cacheKey, response, CACHE_TTL.ACTIVITY_LOGS);
}

/**
 * Cache new log to recent logs list
 */
export async function cacheNewLog(log: any): Promise<void> {
  try {
    const redis = getRedisClient();
    const cacheKey = "activity-logs:recent:100";
    await redis.lpush(cacheKey, JSON.stringify(log));
    await redis.ltrim(cacheKey, 0, 99); // Keep only 100
    await redis.expire(cacheKey, 3600); // 1 hour TTL
  } catch (error) {
    logger.error("Failed to cache new log:", error);
  }
}

/**
 * Invalidate activity logs cache
 */
export async function invalidateLogsCache(): Promise<void> {
  try {
    await deleteCacheByPattern("activity-logs:*");
  } catch (error) {
    logger.error("Failed to invalidate logs cache:", error);
  }
}
