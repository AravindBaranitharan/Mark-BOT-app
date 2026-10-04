import {
  getCache,
  setCache,
  deleteCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { logger } from "@/lib/logger";

const SHOOT_BY_ID_PREFIX = "shoots:byid:";

/**
 * Get cached shoot by ID (includes stages).
 */
export async function getCachedShootById(shootId: string): Promise<any | null> {
  return getCache<any>(SHOOT_BY_ID_PREFIX + shootId);
}

/**
 * Cache shoot by ID.
 */
export async function setCachedShootById(
  shootId: string,
  data: any,
): Promise<void> {
  await setCache(SHOOT_BY_ID_PREFIX + shootId, data, CACHE_TTL.SHOOT_BY_ID);
}

/**
 * Invalidate single-shoot cache (call when shoot or its stages change).
 */
export async function invalidateShootByIdCache(shootId: string): Promise<void> {
  try {
    await deleteCache(SHOOT_BY_ID_PREFIX + shootId);
  } catch (error) {
    logger.error("Failed to invalidate shoot-by-id cache:", error);
  }
}

/**
 * Get cached shoots for calendar
 */
export async function getCachedShoots(
  year: number,
  month: number,
  teamId?: string
): Promise<any[] | null> {
  const cacheKey = `shoots:calendar:v2:${year}:${month}:${teamId || "all"}`;
  return getCache<any[]>(cacheKey);
}

/**
 * Cache shoots for calendar
 */
export async function cacheShoots(
  shoots: any[],
  year: number,
  month: number,
  teamId?: string
): Promise<void> {
  const cacheKey = `shoots:calendar:v2:${year}:${month}:${teamId || "all"}`;
  await setCache(cacheKey, shoots, CACHE_TTL.SHOOTS_CALENDAR);
}

/**
 * Invalidate shoot cache
 */
export async function invalidateShootCache(
  shootDate?: Date,
  shootId?: string,
): Promise<void> {
  try {
    if (shootId) {
      await invalidateShootByIdCache(shootId);
    }
    if (shootDate) {
      const year = shootDate.getFullYear();
      const month = shootDate.getMonth() + 1;
      const pattern = `shoots:calendar:v2:${year}:${month}:*`;
      await deleteCacheByPattern(pattern);
    } else if (shootId === undefined) {
      await deleteCacheByPattern("shoots:calendar:*");
    }
  } catch (error) {
    logger.error("Failed to invalidate shoot cache:", error);
  }
}

