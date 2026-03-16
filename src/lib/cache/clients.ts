import { logger } from "@/lib/logger";
import {
  getCache,
  setCache,
  deleteCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";

/**
 * Get cached client list
 */
export async function getCachedClients(
  teamId?: string,
  includeInactive: boolean = false,
): Promise<any[] | null> {
  const cacheKey = `clients:list:${teamId || "all"}:${includeInactive}`;
  return getCache<any[]>(cacheKey);
}

/**
 * Cache client list
 */
export async function cacheClients(
  clients: any[],
  teamId?: string,
  includeInactive: boolean = false,
): Promise<void> {
  const cacheKey = `clients:list:${teamId || "all"}:${includeInactive}`;
  await setCache(cacheKey, clients, CACHE_TTL.CLIENT_LIST);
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
