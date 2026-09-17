import Redis from "ioredis";
import { headers } from "next/headers";
import { jwtVerify } from "jose";

import { logger } from "@/lib/logger";
import { getAuthSecretBytes } from "@/lib/auth/jwt-secret";
import {
  resolveChannelOrgPrefix as resolveOrgPrefixFromClaims,
  scopeChannel,
  GLOBAL_CHANNEL_SCOPE,
} from "@/lib/realtime/channel-scope";

// Redis client for pub/sub and cache (single entry point for all Redis connections)
let redisClient: Redis | null = null;
let redisSubscriber: Redis | null = null;

/**
 * Resolve Redis connection from env. Handles:
 * - REDIS_URL: full URL (redis:// or rediss://) or host:port
 * - REDIS_PASSWORD: used when URL has no credentials or for host:port
 * - REDIS_TLS=false: use redis:// instead of rediss:// (avoids ERR_SSL_WRONG_VERSION_NUMBER on non-TLS ports)
 */
function getRedisConnectionOptions(): {
  url?: string;
  host?: string;
  port?: number;
  password?: string;
  maxRetriesPerRequest: number | null;
  retryStrategy: (times: number) => number;
} {
  const redisUrl = process.env.REDIS_URL;
  const redisPassword = process.env.REDIS_PASSWORD;
  const useTls = process.env.REDIS_TLS !== "false";
  const resolvedUrl =
    redisUrl && !useTls && redisUrl.startsWith("rediss://")
      ? redisUrl.replace("rediss://", "redis://")
      : redisUrl;
  const isFullUrl =
    resolvedUrl &&
    (resolvedUrl.startsWith("redis://") || resolvedUrl.startsWith("rediss://"));

  const retryStrategy = (times: number) =>
    Math.min(times * 50, 2000);

  if (isFullUrl) {
    return {
      url: resolvedUrl,
      password: redisPassword || undefined,
      maxRetriesPerRequest: 3,
      retryStrategy,
    };
  }
  if (redisUrl) {
    const [host, portStr] = redisUrl.split(":");
    const port = parseInt(portStr ?? "6379", 10);
    return {
      host: host || "localhost",
      port,
      password: redisPassword || undefined,
      maxRetriesPerRequest: 3,
      retryStrategy,
    };
  }
  return {
    host: "localhost",
    port: 6379,
    maxRetriesPerRequest: 3,
    retryStrategy: () => 0,
  };
}

const REDIS_CONNECT_TIMEOUT_MS = 3000;

function createRedisClient(options: {
  maxRetriesPerRequest?: number | null;
  lazyConnect?: boolean;
}): Redis {
  const opts = getRedisConnectionOptions();
  const common = {
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
    maxRetriesPerRequest: options.maxRetriesPerRequest ?? opts.maxRetriesPerRequest,
    retryStrategy: opts.retryStrategy,
    lazyConnect: options.lazyConnect,
  };
  if (opts.url) {
    return new Redis(opts.url, {
      password: opts.password,
      ...common,
    });
  }
  return new Redis({
    host: opts.host,
    port: opts.port,
    password: opts.password,
    ...common,
  });
}

export function getRedisClient(): Redis {
  if (!redisClient) {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      console.warn(
        "⚠️ REDIS_URL not set. SSE and pub/sub features will be disabled.",
      );
      redisClient = new Redis({
        host: "localhost",
        port: 6379,
        retryStrategy: () => null,
        lazyConnect: true,
      });
    } else {
      redisClient = createRedisClient({
        maxRetriesPerRequest: 3,
      });
      redisClient.on("error", (err) => {
        logger.error("Redis client error:", err);
      });
      redisClient.on("connect", () => {
        console.log("✅ Redis client connected");
      });
    }
  }
  return redisClient;
}

export function getRedisSubscriber(): Redis {
  if (!redisSubscriber) {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      console.warn(
        "⚠️ REDIS_URL not set. SSE and pub/sub features will be disabled.",
      );
      redisSubscriber = new Redis({
        host: "localhost",
        port: 6379,
        retryStrategy: () => null,
        lazyConnect: true,
      });
    } else {
      const opts = getRedisConnectionOptions();
      const baseOptions = {
        password: opts.password,
        connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
        maxRetriesPerRequest: null as number | null,
        retryStrategy: opts.retryStrategy,
      };
      if (opts.url) {
        redisSubscriber = new Redis(opts.url, baseOptions);
      } else {
        redisSubscriber = new Redis({
          host: opts.host,
          port: opts.port,
          ...baseOptions,
        });
      }
      redisSubscriber.on("error", (err) => {
        logger.error("Redis subscriber error:", err);
      });
      redisSubscriber.on("connect", () => {
        console.log("✅ Redis subscriber connected");
      });
    }
  }
  return redisSubscriber;
}

/**
 * Decode the mobile app's Bearer JWT to recover tenant scope when there is no
 * NextAuth cookie session. Mirrors resolveMobileScope() in
 * @/lib/db/tenant-extension.ts (ARCH-01) — mobile requests never establish a
 * NextAuth session, so this is the only way to scope their channel names.
 *
 * Fails closed: any missing/invalid/pre-fix token resolves to a dedicated
 * "no tenant" scope, never to the shared _global one.
 */
async function resolveMobileChannelOrgPrefix(): Promise<string | null> {
  let authHeader: string | null;
  try {
    const headerList = await headers();
    authHeader = headerList.get("authorization");
  } catch {
    return null;
  }

  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getAuthSecretBytes());
    if (payload.isSuperAdmin === true) return GLOBAL_CHANNEL_SCOPE;
    const organizationId = payload.organizationId;
    if (typeof organizationId !== "string" || !organizationId) {
      return "__no_tenant__";
    }
    return organizationId;
  } catch (err) {
    logger.error("[pubsub] mobile JWT verification failed", err);
    return "__no_tenant__";
  }
}

/**
 * Resolve the org scope a published channel should be namespaced under
 * (BACK-01). Derived server-side at publish time, mirroring
 * resolveTenantPrefix() in @/lib/cache.
 */
async function resolveChannelOrgPrefix(): Promise<string> {
  try {
    // Dynamic import: @/lib/auth/config transitively imports the login
    // rate-limiter, which imports this module for its Redis client — a
    // static top-level import here would create a require cycle.
    const { auth } = await import("@/lib/auth/config");
    const session = await auth();
    if (session?.user) {
      return resolveOrgPrefixFromClaims(
        session.user.organizationId,
        session.user.isSuperAdmin,
      );
    }
  } catch {
    // `auth()` can throw when called outside a request scope — fall through
    // to the mobile Bearer JWT check below.
  }

  const mobilePrefix = await resolveMobileChannelOrgPrefix();
  return mobilePrefix ?? GLOBAL_CHANNEL_SCOPE;
}

// Publish a message to a channel (Redis + Ably when ABLY_API_KEY is set).
// The channel is namespaced by the caller's organization so pub/sub traffic
// never crosses tenants (BACK-01).
export async function publish(
  channel: string,
  message: string | object,
): Promise<void> {
  const orgPrefix = await resolveChannelOrgPrefix();
  const scopedChannel = scopeChannel(orgPrefix, channel);

  try {
    const client = getRedisClient();
    const messageStr =
      typeof message === "string" ? message : JSON.stringify(message);
    await client.publish(scopedChannel, messageStr);
  } catch (error) {
    logger.error(`Failed to publish to channel ${scopedChannel}:`, error);
    // Don't throw - allow app to continue without Redis
  }
  // Also publish to Ably for real-time client updates (no long-lived serverless SSE)
  const { publishToAbly } = await import("@/lib/realtime");
  await publishToAbly(scopedChannel, message).catch(() => {
    // Already logged in publishToAbly; avoid unhandled rejection
  });
}

// Subscribe to channels and return a cleanup function
export async function subscribe(
  channels: string[],
  onMessage: (channel: string, message: string) => void,
): Promise<() => void> {
  try {
    const subscriber = getRedisSubscriber();
    await subscriber.subscribe(...channels);

    subscriber.on("message", (channel, message) => {
      onMessage(channel, message);
    });

    return async () => {
      try {
        await subscriber.unsubscribe(...channels);
      } catch (error) {
        logger.error("Error unsubscribing:", error);
      }
    };
  } catch (error) {
    logger.error("Failed to subscribe to channels:", error);
    // Return a no-op cleanup function
    return async () => {};
  }
}

// Check if Redis is available
export function isRedisAvailable(): boolean {
  return !!process.env.REDIS_URL;
}
