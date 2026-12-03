import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs';
import { refreshAccessToken } from '../api/client';
import type { FeedMessage } from '../api/types';
import { useAuthStore } from '../store/authStore';

function socketUrl(): string {
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${window.location.host}/ws`;
}

/**
 * One STOMP connection for the app. The access token goes in the CONNECT frame; it is refreshed before every
 * (re)connect so a long-open tab keeps working.
 */
class LiveConnection {
  private client: Client | null = null;
  private wanted = new Map<string, Set<(m: FeedMessage) => void>>();
  private active = new Map<string, StompSubscription>();
  private listeners = new Set<(connected: boolean) => void>();

  subscribe(destination: string, handler: (m: FeedMessage) => void): () => void {
    this.ensureClient();
    let handlers = this.wanted.get(destination);
    if (!handlers) {
      handlers = new Set();
      this.wanted.set(destination, handlers);
      this.attach(destination);
    }
    handlers.add(handler);
    return () => {
      const set = this.wanted.get(destination);
      set?.delete(handler);
      if (set && set.size === 0) {
        this.wanted.delete(destination);
        this.active.get(destination)?.unsubscribe();
        this.active.delete(destination);
      }
    };
  }

  onStatus(listener: (connected: boolean) => void): () => void {
    this.listeners.add(listener);
    listener(!!this.client?.connected);
    return () => this.listeners.delete(listener);
  }

  stop() {
    void this.client?.deactivate();
    this.client = null;
    this.active.clear();
    this.wanted.clear();
  }

  private attach(destination: string) {
    if (!this.client?.connected || this.active.has(destination)) {
      return;
    }
    const sub = this.client.subscribe(destination, (frame: IMessage) => {
      let message: FeedMessage;
      try {
        message = JSON.parse(frame.body) as FeedMessage;
      } catch {
        return;
      }
      this.wanted.get(destination)?.forEach((h) => h(message));
    });
    this.active.set(destination, sub);
  }

  private ensureClient() {
    if (this.client) {
      return;
    }
    const client = new Client({
      brokerURL: socketUrl(),
      reconnectDelay: 3000,
      heartbeatIncoming: 20000,
      heartbeatOutgoing: 20000,
      beforeConnect: async () => {
        let token = useAuthStore.getState().accessToken;
        if (!token) {
          token = await refreshAccessToken();
        }
        client.connectHeaders = { Authorization: `Bearer ${token}` };
      },
      onConnect: () => {
        this.active.clear();
        this.wanted.forEach((_h, destination) => this.attach(destination));
        this.listeners.forEach((l) => l(true));
      },
      onWebSocketClose: () => {
        this.active.clear();
        this.listeners.forEach((l) => l(false));
      },
      onStompError: () => {
        // usually an expired token: drop it so beforeConnect fetches a fresh one on the next try
        useAuthStore.setState({ accessToken: null });
      },
    });
    this.client = client;
    client.activate();
  }
}

export const live = new LiveConnection();
