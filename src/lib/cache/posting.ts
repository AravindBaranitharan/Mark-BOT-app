import { logger } from "@/lib/logger";
import {
  getCache,
  setCache,
  deleteCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";

const key = (clientId: string, videoMonth: string) =>
  `posting:counter:${clientId}:${videoMonth}`;

/**
 * Get cached posting counter for client + videoMonth
 */
export async function getCachedPostingCounter(
  clientId: string,
  videoMonth: string,
): Promise<any | null> {
  return getCache(key(clientId, videoMonth));
}

/**
 * Cache posting counter response
 */
export async function cachePostingCounter(
  clientId: string,
  videoMonth: string,
  data: any,
): Promise<void> {
  await setCache(key(clientId, videoMonth), data, CACHE_TTL.POSTING_COUNTER);
}

/**
 * Invalidate posting counter cache (client+month or all for client)
 */
export async function invalidatePostingCounterCache(
  clientId: string,
  videoMonth?: string,
): Promise<void> {
  try {
    if (videoMonth) {
      await deleteCache(key(clientId, videoMonth));
    } else {
      await deleteCacheByPattern(`posting:counter:${clientId}:*`);
    }
  } catch (error) {
    logger.error("Failed to invalidate posting counter cache:", error);
  }
}
