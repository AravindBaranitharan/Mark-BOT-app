import {
  getCache,
  setCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { logger } from "@/lib/logger";

function listKey(teamId?: string, position?: string, limit?: number): string {
  const t = teamId ?? "all";
  const p = position ?? "all";
  const l = limit ?? "default";
  // v2: lists cached before client logins were excluded still contain clients
  return `staff:list:v2:${t}:${p}:${l}`;
}

/**
 * Get cached staff list (first page only — see setCachedStaffList).
 */
export async function getCachedStaffList(
  teamId?: string,
  position?: string,
  limit?: number,
): Promise<{ data: any[]; total: number } | null> {
  return getCache<{ data: any[]; total: number }>(listKey(teamId, position, limit));
}

/**
 * Cache staff list. Callers only cache the plain first page (offset 0) —
 * paginated results aren't cached (see BACK-03).
 */
export async function setCachedStaffList(
  staff: { data: any[]; total: number },
  teamId?: string,
  position?: string,
  limit?: number,
): Promise<void> {
  await setCache(listKey(teamId, position, limit), staff, CACHE_TTL.STAFF_LIST);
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
