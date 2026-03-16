import {
  getCache,
  setCache,
  deleteCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { UserRole } from "@prisma/client";

import { logger } from "@/lib/logger";
/**
 * Get cached dashboard stats
 */
export async function getCachedDashboardStats(
  userId: string,
  role: UserRole
): Promise<any | null> {
  const cacheKey = `dashboard:stats:${userId}:${role}`;
  return getCache(cacheKey);
}

/**
 * Cache dashboard stats
 */
export async function cacheDashboardStats(
  userId: string,
  role: UserRole,
  stats: any
): Promise<void> {
  const cacheKey = `dashboard:stats:${userId}:${role}`;
  await setCache(cacheKey, stats, CACHE_TTL.DASHBOARD_STATS);
}

/**
 * Invalidate dashboard stats cache
 */
export async function invalidateDashboardStats(userId?: string): Promise<void> {
  try {
    if (userId) {
      // Invalidate specific user's stats
      const pattern = `dashboard:stats:${userId}:*`;
      await deleteCacheByPattern(pattern);
    } else {
      // Invalidate all dashboard stats
      await deleteCacheByPattern("dashboard:stats:*");
      await deleteCache("dashboard:overview:global");
    }
  } catch (error) {
    logger.error("Failed to invalidate dashboard stats cache:", error);
  }
}

/**
 * Get cached global overview
 */
export async function getCachedGlobalOverview(): Promise<any | null> {
  return getCache("dashboard:overview:global");
}

/**
 * Cache global overview
 */
export async function cacheGlobalOverview(overview: any): Promise<void> {
  await setCache(
    "dashboard:overview:global",
    overview,
    CACHE_TTL.DASHBOARD_STATS
  );
}
