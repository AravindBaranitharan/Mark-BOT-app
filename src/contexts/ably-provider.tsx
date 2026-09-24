"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import type { Message, Realtime } from "ably";
import { resolveChannelOrgPrefix, scopeChannel } from "@/lib/realtime/channel-scope";

/** Event name used for all server-published messages (must match src/lib/realtime.ts) */
const ABLY_UPDATE_EVENT = "update";

/** Separator used to join/split multi-channel keys for useMemo/useEffect deps. */
const CHANNEL_KEY_SEP = String.fromCharCode(31);

type AblyClient = Realtime | null;

const AblyContext = createContext<AblyClient>(null);

let clientInstance: AblyClient = null;

/** Set once the token endpoint reports realtime isn't configured (503). */
let realtimeUnavailable = false;

async function getAblyClient(): Promise<AblyClient> {
  if (realtimeUnavailable) return null;
  if (!clientInstance) {
    // Realtime is optional (no ABLY_API_KEY => the token route answers 503).
    // Probe once so we don't spin up a client that retries authUrl forever.
    try {
      const probe = await fetch("/api/ably/token", { cache: "no-store" });
      if (probe.status === 503) {
        realtimeUnavailable = true;
        return null;
      }
    } catch {
      // Network blip — fall through and let ably-js handle its own retries.
    }

    const Ably = (await import("ably")).default;
    clientInstance = new Ably.Realtime({
      // Token auth: the browser never sees the raw ABLY_API_KEY. The client
      // fetches (and auto-renews) a short-lived, per-user, channel-scoped
      // token from our own server instead — see /api/ably/token/route.ts.
      authUrl: "/api/ably/token",
      authMethod: "GET",
    });
    clientInstance.connection.on("failed", (stateChange) => {
      console.error("[Ably] Connection failed:", stateChange.reason);
    });
  }
  return clientInstance;
}

export function AblyProvider({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  const [client, setClient] = useState<AblyClient>(clientInstance);

  React.useEffect(() => {
    let isMounted = true;
    // /api/ably/token requires a session, and there's nothing to subscribe
    // to before sign-in, so don't even attempt a connection until then.
    if (status !== "authenticated" || client) return () => {};

    getAblyClient()
      .then((loadedClient) => {
        if (isMounted) setClient(loadedClient);
      })
      .catch((error) => {
        console.error("[Ably] Failed to load realtime client:", error);
      });

    return () => {
      isMounted = false;
    };
  }, [status, client]);

  return (
    <AblyContext.Provider value={client}>
      {children}
    </AblyContext.Provider>
  );
}

export function useAbly(): AblyClient {
  return useContext(AblyContext);
}

/**
 * The caller's org channel-namespace prefix ("org:{organizationId}:...",
 * see BACK-01), or null while the session hasn't loaded yet. Every channel
 * name passed to useAblyChannel(s) is scoped through this before
 * subscribing, so components keep using bare names (e.g. "clients:updated")
 * while the actual Ably/Redis traffic stays tenant-isolated.
 */
function useChannelOrgPrefix(): string | null {
  const { data: session, status } = useSession();
  const hasUser = !!session?.user;
  const organizationId = session?.user?.organizationId ?? null;
  const isSuperAdmin = session?.user?.isSuperAdmin ?? false;
  return useMemo(() => {
    if (status !== "authenticated" || !hasUser) return null;
    return resolveChannelOrgPrefix(organizationId, isSuperAdmin);
  }, [status, hasUser, organizationId, isSuperAdmin]);
}

/**
 * Subscribe to an Ably channel and run handler on "update" events.
 * No-op if Ably is not configured.
 */
export function useAblyChannel<T = unknown>(
  channelName: string | null,
  onMessage: (data: T) => void,
) {
  const client = useAbly();
  const orgPrefix = useChannelOrgPrefix();
  const scopedChannelName =
    channelName && orgPrefix ? scopeChannel(orgPrefix, channelName) : null;

  const stableOnMessage = useCallback(
    (msg: Message) => {
      try {
        const data = msg.data as T;
        if (data != null) onMessage(data);
      } catch (err) {
        console.error("[Ably] channel message error:", err);
      }
    },
    [onMessage],
  );

  React.useEffect(() => {
    if (!client || !scopedChannelName) return () => {};

    const channel = client.channels.get(scopedChannelName);
    channel.subscribe(ABLY_UPDATE_EVENT, stableOnMessage);

    return () => {
      channel.unsubscribe(ABLY_UPDATE_EVENT, stableOnMessage);
    };
  }, [client, scopedChannelName, stableOnMessage]);
}

/**
 * Subscribe to multiple Ably channels with the same handler.
 * No-op if Ably is not configured.
 */
export function useAblyChannels<T = unknown>(
  channelNames: string[],
  onMessage: (data: T) => void,
) {
  const client = useAbly();
  const orgPrefix = useChannelOrgPrefix();
  const channelNamesKey = channelNames.join(CHANNEL_KEY_SEP);
  const scopedChannelNamesKey =
    orgPrefix && channelNamesKey
      ? channelNamesKey
          .split(CHANNEL_KEY_SEP)
          .map((name) => scopeChannel(orgPrefix, name))
          .join(CHANNEL_KEY_SEP)
      : "";

  const stableOnMessage = useCallback(
    (msg: Message) => {
      try {
        const data = msg.data as T;
        if (data != null) onMessage(data);
      } catch (err) {
        console.error("[Ably] channel message error:", err);
      }
    },
    [onMessage],
  );

  React.useEffect(() => {
    if (!client || !scopedChannelNamesKey) return () => {};

    const channels = scopedChannelNamesKey
      .split(CHANNEL_KEY_SEP)
      .map((name) => client.channels.get(name));
    channels.forEach((ch) => ch.subscribe(ABLY_UPDATE_EVENT, stableOnMessage));

    return () => {
      channels.forEach((ch) =>
        ch.unsubscribe(ABLY_UPDATE_EVENT, stableOnMessage),
      );
    };
  }, [client, scopedChannelNamesKey, stableOnMessage]);
}
