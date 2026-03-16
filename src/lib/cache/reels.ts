import { getCache, setCache, deleteCacheByPattern, CACHE_TTL } from "./index";

import { logger } from "@/lib/logger";
const norm = (v?: string | null) => (v == null || v === "" ? "all" : v);

function listKey(
  clientId?: string | null,
  shootId?: string | null,
  videoStatus?: string | null,
): string {
  return `reels:list:${norm(clientId)}:${norm(shootId)}:${norm(videoStatus)}`;
}

/**
 * Get cached reels list (current API filters by shootId only)
 */
export async function getCachedReels(shootId: string): Promise<any[] | null> {
  const key = listKey("all", shootId, "all");
  return getCache<any[]>(key);
}

/**
 * Cache reels list
 */
export async function cacheReels(
  data: any[],
  shootId: string,
  clientId?: string | null,
  videoStatus?: string | null,
): Promise<void> {
  const key = listKey(clientId ?? "all", shootId, videoStatus ?? "all");
  await setCache(key, data, CACHE_TTL.REELS_LIST);
}

/**
 * Invalidate reels cache (by client and/or shoot; no args = all)
 */
export async function invalidateReelCache(
  clientId?: string | null,
  shootId?: string | null,
): Promise<void> {
  try {
    if (shootId) {
      await deleteCacheByPattern(`reels:list:*:${shootId}:*`);
    }
    if (clientId) {
      await deleteCacheByPattern(`reels:list:${clientId}:*`);
    }
    if (!shootId && !clientId) {
      await deleteCacheByPattern("reels:list:*");
    }
  } catch (error) {
    logger.error("Failed to invalidate reels cache:", error);
  }
}
