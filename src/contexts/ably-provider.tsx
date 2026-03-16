"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import Ably from "ably";

/** Event name used for all server-published messages (must match src/lib/realtime.ts) */
const ABLY_UPDATE_EVENT = "update";

const ABLY_CLIENT_KEY = process.env.NEXT_PUBLIC_ABLY_CLIENT_KEY;

type AblyClient = Ably.Realtime | null;

const AblyContext = createContext<AblyClient>(null);

let clientInstance: AblyClient = null;

function getAblyClient(): AblyClient {
  if (!ABLY_CLIENT_KEY) return null;
  if (!clientInstance) {
    clientInstance = new Ably.Realtime({
      key: ABLY_CLIENT_KEY,
      // Do not pass clientId unless it's string | null - Ably rejects undefined
    });
  }
  return clientInstance;
}

export function AblyProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState<AblyClient>(() => getAblyClient());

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
 * Subscribe to an Ably channel and run handler on "update" events.
 * No-op if Ably is not configured.
 */
export function useAblyChannel<T = unknown>(
  channelName: string | null,
  onMessage: (data: T) => void,
) {
  const client = useAbly();

  const stableOnMessage = useCallback(
    (msg: Ably.Message) => {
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
    if (!client || !channelName) return () => {};

    const channel = client.channels.get(channelName);
    channel.subscribe(ABLY_UPDATE_EVENT, stableOnMessage);

    return () => {
      channel.unsubscribe(ABLY_UPDATE_EVENT, stableOnMessage);
    };
  }, [client, channelName, stableOnMessage]);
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

  const stableOnMessage = useCallback(
    (msg: Ably.Message) => {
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
    if (!client || channelNames.length === 0) return () => {};

    const channels = channelNames.map((name) => client.channels.get(name));
    channels.forEach((ch) => ch.subscribe(ABLY_UPDATE_EVENT, stableOnMessage));

    return () => {
      channels.forEach((ch) =>
        ch.unsubscribe(ABLY_UPDATE_EVENT, stableOnMessage),
      );
    };
  }, [client, channelNames.join(","), stableOnMessage]);
}
