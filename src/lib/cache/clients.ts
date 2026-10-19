import { logger } from "@/lib/logger";
import {
  getCache,
  setCache,
  deleteCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";

/**
 * Get cached client list (first page only — see cacheClients)
 */
export async function getCachedClients(
  teamId?: string,
  includeInactive: boolean = false,
  limit: number = 50,
): Promise<{ data: any[]; pagination: Record<string, number | boolean> } | null> {
  const cacheKey = `clients:list:${teamId || "all"}:${includeInactive}:${limit}`;
  return getCache<{ data: any[]; pagination: Record<string, number | boolean> }>(
    cacheKey,
  );
}

/**
 * Cache client list. Callers only cache the plain first page (offset 0, no
 * search) — paginated/search results aren't cached.
 */
export async function cacheClients(
  result: { data: any[]; pagination: Record<string, number | boolean> },
  teamId?: string,
  includeInactive: boolean = false,
  limit: number = 50,
): Promise<void> {
  const cacheKey = `clients:list:${teamId || "all"}:${includeInactive}:${limit}`;
  await setCache(cacheKey, result, CACHE_TTL.CLIENT_LIST);
}

const clientByIdKey = (id: string) => `clients:byid:${id}`;

/**
 * Get cached client by ID (detail view)
 */
export async function getCachedClient(clientId: string): Promise<any | null> {
  return getCache<any>(clientByIdKey(clientId));
}

/**
 * Cache client by ID
 */
export async function cacheClient(clientId: string, data: any): Promise<void> {
  await setCache(clientByIdKey(clientId), data, CACHE_TTL.CLIENT_BY_ID);
}

/**
 * Invalidate client cache (list and optionally single client by ID)
 */
/** Several clients at once: each client's own entry, then a single sweep of the lists. */
export async function invalidateManyClientCaches(clientIds: string[]): Promise<void> {
  try {
    await Promise.all(clientIds.map((id) => deleteCache(clientByIdKey(id))));
    await deleteCacheByPattern("clients:list:*");
  } catch (error) {
    logger.error("Failed to invalidate client caches:", error);
  }
}

export async function invalidateClientCache(
  teamId?: string,
  clientId?: string,
): Promise<void> {
  try {
    if (clientId) {
      await deleteCache(clientByIdKey(clientId));
    }
    if (teamId) {
      await deleteCacheByPattern(`clients:list:${teamId}:*`);
    } else {
      await deleteCacheByPattern("clients:list:*");
    }
  } catch (error) {
    logger.error("Failed to invalidate client cache:", error);
  }
}
