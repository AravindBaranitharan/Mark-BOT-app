/**
 * Ably real-time publish (server-side only).
 * Used by pubsub so every Redis publish also pushes to Ably when ABLY_API_KEY is set.
 * Channel names match Redis (e.g. shoots:created, shoots:team:123).
 * Event name is "update" so clients subscribe with channel.subscribe("update", handler).
 */

import Ably from "ably";
import { logger } from "@/lib/logger";

const ABLY_EVENT_NAME = "update";

let ablyRest: Ably.Rest | null = null;

/**
 * Shared server-side Ably REST client (holds the real ABLY_API_KEY).
 * Used both to publish events (below) and to mint per-user token requests
 * for the browser (see /api/ably/token) — the key itself never leaves the server.
 */
export function getAblyRest(): Ably.Rest | null {
  const key = process.env.ABLY_API_KEY;
  if (!key) return null;
  if (!ablyRest) {
    ablyRest = new Ably.Rest({ key });
  }
  return ablyRest;
}

/**
 * Publish a message to an Ably channel (server-only).
 * No-op if ABLY_API_KEY is not set. Logs and swallows errors so Redis path is unaffected.
 */
export async function publishToAbly(
  channel: string,
  message: string | object,
): Promise<void> {
  const rest = getAblyRest();
  if (!rest) return;

  try {
    const data = typeof message === "string" ? message : message;
    await rest.channels.get(channel).publish(ABLY_EVENT_NAME, data);
  } catch (error) {
    logger.error(`[Ably] Failed to publish to ${channel}:`, error);
    // Do not throw - allow app to continue; Redis publish already succeeded
  }
}

export const ABLY_UPDATE_EVENT = ABLY_EVENT_NAME;
