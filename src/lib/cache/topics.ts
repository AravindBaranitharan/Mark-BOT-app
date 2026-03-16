import {
  getCache,
  setCache,
  deleteCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { logger } from "@/lib/logger";

function key(shootId: string): string {
  return `topics:shoot:${shootId}`;
}

export async function getCachedTopics(shootId: string): Promise<any[] | null> {
  return getCache<any[]>(key(shootId));
}

export async function setCachedTopics(
  shootId: string,
  topics: any[],
): Promise<void> {
  await setCache(key(shootId), topics, CACHE_TTL.TOPICS_BY_SHOOT);
}

export async function invalidateTopicsCache(shootId?: string): Promise<void> {
  try {
    if (shootId) {
      await deleteCache(key(shootId));
    } else {
      await deleteCacheByPattern("topics:shoot:*");
    }
  } catch (error) {
    logger.error("Failed to invalidate topics cache:", error);
  }
}
