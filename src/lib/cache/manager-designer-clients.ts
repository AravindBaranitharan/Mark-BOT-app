import { getCache, setCache, deleteCache, CACHE_TTL } from "./index";

import { logger } from "@/lib/logger";
const managerKey = (managerId: string) => `manager:clients:${managerId}`;
const designerKey = (designerId: string) => `designer:clients:${designerId}`;

/** Manager clients */
export async function getCachedManagerClients(
  managerId: string,
): Promise<any[] | null> {
  return getCache<any[]>(managerKey(managerId));
}

export async function cacheManagerClients(
  managerId: string,
  data: any[],
): Promise<void> {
  await setCache(managerKey(managerId), data, CACHE_TTL.MANAGER_CLIENTS);
}

export async function invalidateManagerClientsCache(
  managerId: string,
): Promise<void> {
  try {
    await deleteCache(managerKey(managerId));
  } catch (error) {
    logger.error("Failed to invalidate manager clients cache:", error);
  }
}

/** Designer clients */
export async function getCachedDesignerClients(
  designerId: string,
): Promise<any[] | null> {
  return getCache<any[]>(designerKey(designerId));
}

export async function cacheDesignerClients(
  designerId: string,
  data: any[],
): Promise<void> {
  await setCache(designerKey(designerId), data, CACHE_TTL.DESIGNER_CLIENTS);
}

export async function invalidateDesignerClientsCache(
  designerId: string,
): Promise<void> {
  try {
    await deleteCache(designerKey(designerId));
  } catch (error) {
    logger.error("Failed to invalidate designer clients cache:", error);
  }
}
