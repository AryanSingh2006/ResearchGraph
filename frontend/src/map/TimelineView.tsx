import { useEffect, useMemo, useState } from 'react';
import { MAX_EVENTS, useTimeline } from '../api/timeline';
import type { MapSnapshot, Tag } from '../api/types';
import {
  GraphIcon, HistoryIcon, PauseIcon, PlayIcon, StepBackIcon, StepForwardIcon,
} from '../components/icons';
import { Avatar, EmptyState, ErrorText, IconButton, Spinner } from '../components/ui';
import { timeAgo } from '../lib/format';
import { describe, namesFrom, replay, touchedNodes } from '../lib/replay';
import { useWorkspaceInfo, WorkspaceContext, type WorkspaceInfo } from '../lib/workspaceContext';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import GraphView from './GraphView';

/** Time per step at 1x. */
export const STEP_MS = 1200;
const SPEEDS = [1, 2, 4] as const;
type Speed = (typeof SPEEDS)[number];

interface Props {
  /** The map as it is now; replayed nodes keep their current place until an event moves them. */
  map: MapSnapshot;
  tags: Tag[];
}

/** Replays the workspace's change log on a read-only canvas, one change per step. */
export default function TimelineView({ map, tags }: Props) {
  const { wid } = useWorkspaceInfo();
  const timeline = useTimeline(wid);
  const me = useAuthStore((s) => s.user?.id ?? null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const readOnly = useMemo<WorkspaceInfo>(() => ({ wid, role: 'VIEWER', canEdit: false }), [wid]);

  // the canvas shares the selection with the other views; drop it so no drawer opens over the replay or after it
  useEffect(() => {
    const clear = () => {
      useUiStore.getState().setSelection([]);
      useUiStore.getState().openNode(null);
    };
    clear();
    return clear;
  }, []);

  const events = useMemo(() => timeline.data?.events ?? [], [timeline.data]);
  const last = Math.max(0, events.length - 1);
  const current = Math.min(step, last);
  const event = events[current];

  const before = useMemo(() => replay(events, current, map), [events, current, map]);
  const after = useMemo(() => replay(events, current + 1, map), [events, current, map]);
  const highlight = useMemo(() => touchedNodes(event), [event]);
  const sentence = event ? describe(event, namesFrom(before, me)) : '';

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setTimeout(() => {
      const next = current + 1;
      setStep(next);
      if (next >= last) setPlaying(false);
    }, STEP_MS / speed);
    return () => clearTimeout(timer);
  }, [playing, current, last, speed]);

  if (timeline.isPending) return <Spinner label="Loading the timeline" />;
  if (timeline.error) return <div className="p-6"><ErrorText error={timeline.error} /></div>;
  if (events.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <EmptyState icon={<HistoryIcon size={20} />} title="Nothing to replay yet">
          Every change to the map is recorded here. Add a node or run an agent, then come back.
        </EmptyState>
      </div>
    );
  }

  const go = (to: number) => {
    setPlaying(false);
    setStep(Math.min(Math.max(to, 0), last));
  };
  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    // play at the end starts over
    if (current >= last) setStep(0);
    setPlaying(true);
  };
  const actorName = event?.actor ? (event.actor.id === me ? 'You' : event.actor.name ?? 'Agent') : 'Someone';

  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="relative min-h-0 flex-1">
        <WorkspaceContext.Provider value={readOnly}>
          {after.nodes.length > 0
            ? <GraphView map={after} tags={tags} highlight={highlight} follow hint={false} />
            : (
              <div className="flex h-full items-center justify-center">
                <EmptyState icon={<GraphIcon size={20} />} title="No nodes yet at this point">
                  Step forward to see the first nodes arrive.
                </EmptyState>
              </div>
            )}
        </WorkspaceContext.Provider>
      </div>

      <div role="group" aria-label="Replay controls" className="shrink-0 space-y-2 border-t border-border bg-surface px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <IconButton size="sm" aria-label="Step back" title="Step back" disabled={current === 0} onClick={() => go(current - 1)}>
            <StepBackIcon size={16} />
          </IconButton>
          <IconButton size="sm" variant="primary" aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'}
            onClick={togglePlay}>
            {playing ? <PauseIcon size={16} /> : <PlayIcon size={14} />}
          </IconButton>
          <IconButton size="sm" aria-label="Step forward" title="Step forward" disabled={current === last} onClick={() => go(current + 1)}>
            <StepForwardIcon size={16} />
          </IconButton>
          <input type="range" min={0} max={last} value={current} aria-label="Replay position"
            aria-valuetext={`Change ${current + 1} of ${events.length}`}
            onChange={(e) => go(Number(e.target.value))}
            className="mx-1.5 h-1.5 min-w-0 flex-1 cursor-pointer accent-[var(--rg-accent)]" />
          <span className="shrink-0 text-caption tabular-nums text-fg-subtle">{current + 1} / {events.length}</span>
          <div role="group" aria-label="Replay speed" className="ml-1 hidden shrink-0 gap-0.5 rounded-lg bg-surface-2 p-0.5 ring-1 ring-inset ring-border sm:inline-flex">
            {SPEEDS.map((s) => (
              <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)}
                className={`h-6 rounded-md px-2 text-caption font-medium tabular-nums transition-colors ${speed === s ? 'bg-surface text-fg shadow-xs ring-1 ring-border' : 'text-fg-subtle hover:text-fg'}`}>
                {s}x
              </button>
            ))}
          </div>
        </div>
        {event && (
          <div className="flex min-w-0 items-center gap-2 text-body-sm">
            <Avatar name={actorName} className="h-6 w-6 text-micro" />
            <p className="min-w-0 flex-1 truncate text-fg" aria-live="polite" title={sentence}>{sentence}</p>
            <time dateTime={event.createdAt} title={new Date(event.createdAt).toLocaleString()}
              className="shrink-0 text-caption tabular-nums text-fg-subtle">
              {new Date(event.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              <span className="hidden sm:inline"> ({timeAgo(event.createdAt)})</span>
            </time>
          </div>
        )}
        {timeline.data?.truncated && (
          <p className="text-caption text-fg-subtle">Only the first {MAX_EVENTS.toLocaleString()} changes are replayed.</p>
        )}
      </div>
    </div>
  );
}
