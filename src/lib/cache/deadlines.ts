import { getCache, setCache, deleteCacheByPattern, CACHE_TTL } from "./index";

import { logger } from "@/lib/logger";
function cacheKey(
  teamId?: string | null,
  clientId?: string | null,
  shootIds?: string | null,
): string {
  const team = teamId ?? "all";
  const client = clientId ?? "all";
  const shoots = shootIds
    ? shootIds.split(",").filter(Boolean).sort().join(",")
    : "all";
  return `deadlines:list:${team}:${client}:${shoots}`;
}

/**
 * Get cached deadlines list
 */
export async function getCachedDeadlines(
  teamId?: string | null,
  clientId?: string | null,
  shootIds?: string | null,
): Promise<any[] | null> {
  const key = cacheKey(teamId, clientId, shootIds);
  return getCache<any[]>(key);
}

/**
 * Cache deadlines list
 */
export async function cacheDeadlines(
  deadlines: any[],
  teamId?: string | null,
  clientId?: string | null,
  shootIds?: string | null,
): Promise<void> {
  const key = cacheKey(teamId, clientId, shootIds);
  await setCache(key, deadlines, CACHE_TTL.DEADLINES_LIST);
}

/**
 * Invalidate deadlines cache (by teamId or all)
 */
export async function invalidateDeadlineCache(
  teamId?: string | null,
): Promise<void> {
  try {
    if (teamId) {
      await deleteCacheByPattern(`deadlines:list:${teamId}:*`);
    } else {
      await deleteCacheByPattern("deadlines:list:*");
    }
  } catch (error) {
    logger.error("Failed to invalidate deadlines cache:", error);
  }
}
