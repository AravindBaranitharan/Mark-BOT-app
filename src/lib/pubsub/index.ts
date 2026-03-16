import Redis from "ioredis";

import { logger } from "@/lib/logger";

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

// Publish a message to a channel (Redis + Ably when ABLY_API_KEY is set)
export async function publish(
  channel: string,
  message: string | object,
): Promise<void> {
  try {
    const client = getRedisClient();
    const messageStr =
      typeof message === "string" ? message : JSON.stringify(message);
    await client.publish(channel, messageStr);
  } catch (error) {
    logger.error(`Failed to publish to channel ${channel}:`, error);
    // Don't throw - allow app to continue without Redis
  }
  // Also publish to Ably for real-time client updates (no long-lived serverless SSE)
  const { publishToAbly } = await import("@/lib/realtime");
  await publishToAbly(channel, message).catch(() => {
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
