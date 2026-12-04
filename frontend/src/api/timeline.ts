import { useQuery } from '@tanstack/react-query';
import { get } from './client';
import { keys } from './keys';
import type { TimelineEvent, TimelinePage } from './types';

/** More than this many changes are not loaded; the replay then stops at the last one loaded. */
export const MAX_EVENTS = 10_000;
const PAGE_SIZE = 2000;

export interface Timeline {
  events: TimelineEvent[];
  /** true when the workspace has more than MAX_EVENTS changes. */
  truncated: boolean;
}

/** Follows nextAfterId page by page until the end or the cap. */
export async function loadTimeline(wid: string, max = MAX_EVENTS): Promise<Timeline> {
  const events: TimelineEvent[] = [];
  let afterId = 0;
  for (;;) {
    const page = await get<TimelinePage>(`/workspaces/${wid}/timeline`,
      { afterId, limit: Math.min(PAGE_SIZE, max - events.length) });
    events.push(...page.events);
    if (page.nextAfterId === null) return { events, truncated: false };
    if (events.length >= max) return { events, truncated: true };
    afterId = page.nextAfterId;
  }
}

export function useTimeline(wid: string) {
  return useQuery({ queryKey: keys.timeline(wid), queryFn: () => loadTimeline(wid) });
}
