import { getCache, setCache, deleteCache, CACHE_TTL } from "./index";
import { logger } from "@/lib/logger";

const KEY = "client-accounts:list";

export async function getCachedClientAccounts(): Promise<any[] | null> {
  return getCache<any[]>(KEY);
}

export async function setCachedClientAccounts(data: any[]): Promise<void> {
  await setCache(KEY, data, CACHE_TTL.CLIENT_ACCOUNTS);
}

export async function invalidateClientAccountsCache(): Promise<void> {
  try {
    await deleteCache(KEY);
  } catch (error) {
    logger.error("Failed to invalidate client-accounts cache:", error);
  }
}
