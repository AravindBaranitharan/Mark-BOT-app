import { PrismaClient } from "@prisma/client";

import { devLog, logger } from "@/lib/logger";

// Increase connection timeout for serverless/idle DBs (e.g. Neon). Prisma uses DATABASE_URL
// at runtime; appending connect_timeout gives the DB time to wake from idle.
const CONNECT_TIMEOUT_SEC = 30;
const url = process.env.DATABASE_URL;
if (url && typeof url === "string" && !url.includes("connect_timeout=")) {
  const separator = url.includes("?") ? "&" : "?";
  process.env.DATABASE_URL = `${url}${separator}connect_timeout=${CONNECT_TIMEOUT_SEC}`;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// Prisma Client configuration for serverless environments (Vercel)
// Prisma Client automatically reads DATABASE_URL from environment variables
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });

// Reuse Prisma Client instance across function invocations
// This is critical for serverless environments (Vercel) to avoid connection limits
// In serverless, global variables are reused across invocations in the same container
if (!globalForPrisma.prisma) {
  globalForPrisma.prisma = prisma;
}

// Note: Don't disconnect Prisma in serverless environments
// Prisma Client manages connections automatically and disconnecting
// can interfere with connection pooling in serverless environments

const DEFAULT_RETRIES = 3;
const RETRY_DELAY_MS = 1500;

/** Connect with retries (for idle DBs / cold starts). Uses exponential backoff between attempts. */
export async function connectWithRetry(
  options?: { retries?: number; delayMs?: number }
): Promise<boolean> {
  const retries = options?.retries ?? DEFAULT_RETRIES;
  const delayMs = options?.delayMs ?? RETRY_DELAY_MS;
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await prisma.$connect();
      if (attempt > 1) {
        devLog.log(`[Database] Connection successful on attempt ${attempt}`);
      }
      return true;
    } catch (error) {
      lastError = error;
      logger.error(
        `[Database] Connection attempt ${attempt}/${retries} failed:`,
        error
      );
      if (attempt < retries) {
        const wait = delayMs * Math.pow(1.5, attempt - 1);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }
  logger.error("[Database] Connection failed after retries:", lastError);
  return false;
}

// Connection test helper; retries on failure (e.g. DB waking from idle)
export async function testDatabaseConnection(): Promise<boolean> {
  return connectWithRetry();
}
