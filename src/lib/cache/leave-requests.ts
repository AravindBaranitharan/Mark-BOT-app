import { getCache, setCache, deleteCacheByPattern, CACHE_TTL } from "./index";

import { logger } from "@/lib/logger";
function listKey(
  scope: string,
  status?: string | null,
  startDate?: string | null,
  endDate?: string | null,
): string {
  const s = status ?? "all";
  const start = startDate ?? "";
  const end = endDate ?? "";
  return `leave-requests:list:${scope}:${s}:${start}:${end}`;
}

/**
 * Get cached leave requests list
 */
export async function getCachedLeaveRequests(
  scope: string,
  status?: string | null,
  startDate?: string | null,
  endDate?: string | null,
): Promise<any[] | null> {
  const key = listKey(scope, status, startDate, endDate);
  return getCache<any[]>(key);
}

/**
 * Cache leave requests list
 */
export async function cacheLeaveRequests(
  data: any[],
  scope: string,
  status?: string | null,
  startDate?: string | null,
  endDate?: string | null,
): Promise<void> {
  const key = listKey(scope, status, startDate, endDate);
  await setCache(key, data, CACHE_TTL.LEAVE_REQUESTS);
}

/**
 * Invalidate leave requests cache (for a user and/or global "all" list)
 */
export async function invalidateLeaveRequestsCache(
  userId?: string,
): Promise<void> {
  try {
    if (userId) {
      await deleteCacheByPattern(`leave-requests:list:${userId}:*`);
    }
    await deleteCacheByPattern("leave-requests:list:*");
  } catch (error) {
    logger.error("Failed to invalidate leave requests cache:", error);
  }
}
