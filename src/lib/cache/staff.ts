import {
  getCache,
  setCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { logger } from "@/lib/logger";

function listKey(teamId?: string, position?: string): string {
  const t = teamId ?? "all";
  const p = position ?? "all";
  return `staff:list:${t}:${p}`;
}

/**
 * Get cached staff list (optionally filtered by teamId and position).
 */
export async function getCachedStaffList(
  teamId?: string,
  position?: string,
): Promise<any[] | null> {
  return getCache<any[]>(listKey(teamId, position));
}

/**
 * Cache staff list.
 */
export async function setCachedStaffList(
  staff: any[],
  teamId?: string,
  position?: string,
): Promise<void> {
  await setCache(listKey(teamId, position), staff, CACHE_TTL.STAFF_LIST);
}

/**
 * Invalidate all staff list cache (call after create/update/delete/deactivate/reactivate/close).
 */
export async function invalidateStaffCache(): Promise<void> {
  try {
    await deleteCacheByPattern("staff:list:*");
  } catch (error) {
    logger.error("Failed to invalidate staff cache:", error);
  }
}
