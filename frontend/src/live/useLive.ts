import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { FeedMessage } from '../api/types';
import { applyFeedMessage } from './feed';
import { live } from './stomp';

const CHANNELS = ['actions', 'agents', 'map', 'runs'];

/** Keeps the workspace's cached data in step with the server while the page is open. */
export function useLiveFeed(wid: string): boolean {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    const offs = CHANNELS.map((channel) =>
      live.subscribe(`/topic/workspaces/${wid}/${channel}`, (m) => applyFeedMessage(qc, wid, m)));
    const offStatus = live.onStatus(setConnected);
    return () => {
      offs.forEach((off) => off());
      offStatus();
    };
  }, [qc, wid]);
  return connected;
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
