"use client";

import Pusher from "pusher-js";
import { fetchRealtimeToken } from "./api";

type RealtimeProvider = "ably" | "pusher" | "none";
type EventHandler = (data: any) => void;

const listeners = new Map<string, Set<EventHandler>>();

let activeProvider: RealtimeProvider = "none";
let activeChannel = "default";
let eventSource: EventSource | null = null;
let pusherClient: Pusher | null = null;
let pusherChannel: any = null;
let connectPromise: Promise<{ provider: RealtimeProvider; channel: string }> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

function dispatchEvent(name: string, data: any) {
  const handlers = listeners.get(name);
  if (!handlers) return;
  handlers.forEach((fn) => {
    try {
      fn(data);
    } catch (err) {
      console.error(`Realtime listener error (${name}):`, err);
    }
  });
}

function connectAblySse(channel: string, token: string, expires?: number) {
  if (eventSource) {
    try {
      eventSource.close();
    } catch {}
    eventSource = null;
  }
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }

  const sseUrl = `https://realtime.ably.io/sse?v=1.2&channels=${encodeURIComponent(
    channel
  )}&accessToken=${encodeURIComponent(token)}`;

  const es = new EventSource(sseUrl);
  eventSource = es;

  es.onmessage = (evt) => {
    try {
      const ablyMsg = JSON.parse(evt.data);
      const eventName = ablyMsg?.name;
      if (!eventName) return;

      let payload = ablyMsg.data;
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload);
        } catch {}
      }
      dispatchEvent(eventName, payload);
    } catch (err) {
      console.warn("Ably SSE parse error:", err);
    }
  };

  es.onerror = () => {
    // Reconnect with a fresh short-lived Ably token if SSE drops or token expires
    if (listeners.size > 0 && eventSource === es) {
      es.close();
      eventSource = null;
      connectPromise = null;
      setTimeout(() => {
        if (listeners.size > 0) {
          ensureConnected();
        }
      }, 3000);
    }
  };

  // Proactively rotate Ably token ~2 minutes before expiry
  if (expires && expires > Date.now() + 180000) {
    const delayMs = Math.max(60000, expires - Date.now() - 120000);
    refreshTimer = setTimeout(async () => {
      if (listeners.size === 0) return;
      const fresh = await fetchRealtimeToken("sse");
      if (fresh.provider === "ably" && fresh.channel && fresh.token) {
        connectAblySse(fresh.channel, fresh.token, fresh.expires);
      }
    }, delayMs);
  }
}

async function ensureConnected(): Promise<{ provider: RealtimeProvider; channel: string }> {
  if (activeProvider === "ably" && eventSource) {
    return { provider: activeProvider, channel: activeChannel };
  }
  if (activeProvider === "pusher" && pusherClient) {
    return { provider: activeProvider, channel: activeChannel };
  }
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    const res = await fetchRealtimeToken("sse");

    if (res.provider === "ably" && res.channel && res.token) {
      activeProvider = "ably";
      activeChannel = res.channel;
      connectAblySse(res.channel, res.token, res.expires);
      return { provider: activeProvider, channel: activeChannel };
    }

    const fallbackKey = res.pusherKey || process.env.NEXT_PUBLIC_PUSHER_KEY;
    const fallbackCluster =
      res.pusherCluster || process.env.NEXT_PUBLIC_PUSHER_CLUSTER || "ap2";

    if ((res.provider === "pusher" || fallbackKey) && fallbackKey) {
      activeProvider = "pusher";
      activeChannel = res.channel || "whatsapp-inbox";
      pusherClient = new Pusher(fallbackKey, {
        cluster: fallbackCluster,
        forceTLS: true,
      });
      pusherChannel = pusherClient.subscribe(activeChannel);
      for (const evtName of ["new-message", "status-update", "new-lead"]) {
        pusherChannel.bind(evtName, (data: any) => dispatchEvent(evtName, data));
      }
      return { provider: activeProvider, channel: activeChannel };
    }

    activeProvider = "none";
    activeChannel = res.channel || "default";
    return { provider: activeProvider, channel: activeChannel };
  })();

  try {
    return await connectPromise;
  } finally {
    connectPromise = null;
  }
}

export function resetRealtimeSession(): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  if (eventSource) {
    try {
      eventSource.close();
    } catch {}
    eventSource = null;
  }
  if (pusherClient) {
    try {
      pusherClient.disconnect();
    } catch {}
    pusherClient = null;
    pusherChannel = null;
  }
  activeProvider = "none";
  connectPromise = null;
}

export async function getRealtimeStatus(): Promise<{
  provider: RealtimeProvider;
  channel: string;
}> {
  return ensureConnected();
}

/**
 * Subscribes to a real-time event (`new-message`, `status-update`, `new-lead`) on
 * the current Worker's isolated Ably SSE stream (or legacy Pusher fallback).
 */
export function subscribeRealtimeEvent<T = any>(
  eventName: string,
  handler: (data: T) => void,
  onConnected?: (provider: RealtimeProvider) => void
): () => void {
  let set = listeners.get(eventName);
  if (!set) {
    set = new Set();
    listeners.set(eventName, set);
  }
  set.add(handler);

  let active = true;
  ensureConnected()
    .then((status) => {
      if (active) onConnected?.(status.provider);
    })
    .catch((err) => {
      console.error("Realtime connect failed:", err);
    });

  return () => {
    active = false;
    listeners.get(eventName)?.delete(handler);
  };
}
