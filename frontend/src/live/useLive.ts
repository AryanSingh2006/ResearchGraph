import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { keys } from '../api/keys';
import type { FeedMessage } from '../api/types';
import { applyFeedMessage } from './feed';
import { live } from './stomp';

const CHANNELS = ['actions', 'agents', 'map', 'runs'];

/** How long the first connect may take before the badge stops saying "Connecting" and says "Offline". */
export const CONNECT_GRACE_MS = 8000;

export interface LiveStatus {
  state: 'connecting' | 'live' | 'offline';
  /** The browser itself has no network, not just the socket. */
  browserOffline: boolean;
  /** When updates last flowed: the last message, or the moment the socket dropped. */
  lastUpdateAt: number | null;
}

function browserIsOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** Keeps the workspace's cached data in step with the server while the page is open, and says whether it can. */
export function useLiveFeed(wid: string): LiveStatus {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [graceOver, setGraceOver] = useState(false);
  const [everConnected, setEverConnected] = useState(false);
  const [browserOffline, setBrowserOffline] = useState(browserIsOffline);
  const [lastUpdateAt, setLastUpdateAt] = useState<number | null>(null);

  useEffect(() => {
    let wasConnected = false;
    let hadConnection = false;
    setConnected(false);
    setGraceOver(false);
    setEverConnected(false);
    const offs = CHANNELS.map((channel) =>
      live.subscribe(`/topic/workspaces/${wid}/${channel}`, (m) => {
        setLastUpdateAt(Date.now());
        applyFeedMessage(qc, wid, m);
      }));
    const offStatus = live.onStatus((now) => {
      if (now && hadConnection && !wasConnected) {
        // messages sent while the socket was down are gone; load the current state instead
        for (const key of [keys.actions(wid), keys.agents(wid), keys.experiments(wid), keys.map(wid)]) {
          void qc.invalidateQueries({ queryKey: key });
        }
      }
      if (now) {
        hadConnection = true;
        setEverConnected(true);
      } else if (wasConnected) {
        setLastUpdateAt(Date.now());
      }
      wasConnected = now;
      setConnected(now);
    });
    const timer = setTimeout(() => setGraceOver(true), CONNECT_GRACE_MS);
    return () => {
      offs.forEach((off) => off());
      offStatus();
      clearTimeout(timer);
    };
  }, [qc, wid]);

  useEffect(() => {
    const update = () => setBrowserOffline(browserIsOffline());
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const state = connected && !browserOffline ? 'live'
    : browserOffline || everConnected || graceOver ? 'offline' : 'connecting';
  // one object per change, so the workspace context does not re-render its readers on every page render
  return useMemo(() => ({ state, browserOffline, lastUpdateAt }), [state, browserOffline, lastUpdateAt]);
}

export interface LogLine {
  stream: string;
  line: string;
}

/** Live log lines of one run; starts empty and grows while the run is open. */
export function useRunLog(wid: string, rid: string | null, enabled: boolean): LogLine[] {
  const [lines, setLines] = useState<LogLine[]>([]);
  useEffect(() => {
    setLines([]);
    if (!rid || !enabled) {
      return;
    }
    return live.subscribe(`/topic/workspaces/${wid}/runs/${rid}/log`, (m: FeedMessage) => {
      const data = m.data as { stream: string; line: string };
      setLines((prev) => (prev.length > 2000 ? [...prev.slice(-1500), data] : [...prev, data]));
    });
  }, [wid, rid, enabled]);
  return lines;
}
