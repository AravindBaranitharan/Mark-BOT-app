import {
  getCache,
  setCache,
  deleteCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { logger } from "@/lib/logger";

function listKey(clientId: string, scope: string): string {
  return `posting-records:list:${clientId}:${scope}`;
}

/** scope = 'all' or 'YYYY-MM' (month key). */
export async function getCachedPostingRecordsList(
  clientId: string,
  scope: string,
): Promise<any[] | null> {
  return getCache<any[]>(listKey(clientId, scope));
}

export async function setCachedPostingRecordsList(
  clientId: string,
  scope: string,
  records: any[],
): Promise<void> {
  await setCache(listKey(clientId, scope), records, CACHE_TTL.POSTING_RECORDS_LIST);
}

/** Invalidate all listing caches for a client (call when posting records change). */
export async function invalidatePostingRecordsListCache(
  clientId: string,
): Promise<void> {
  try {
    await deleteCacheByPattern(`posting-records:list:${clientId}:*`);
  } catch (error) {
    logger.error("Failed to invalidate posting records list cache:", error);
  }
}
