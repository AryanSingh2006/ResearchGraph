import { useSyncExternalStore } from 'react';

const KEY = 'rg.demoGuide';

export const DEMO_STEPS = [
  { id: 'map', title: 'Look at the map', hint: 'Three nodes: a paper, a dataset and a question. Click one to open it.' },
  { id: 'link', title: 'Link two nodes', hint: 'Drag from the handle of one node to another, or check the Approvals tab for suggested links.' },
  { id: 'approve', title: 'Approve the experiment', hint: 'Open Agents, then Approvals. Nothing runs until you approve it.' },
  { id: 'result', title: 'Read the result', hint: 'Open the Experiments tab and compare reported and obtained metrics.' },
  { id: 'share', title: 'Replay and share', hint: 'Try the Timeline view, then Share from the More menu.' },
] as const;

export interface DemoGuideState {
  workspaceId: string;
  done: string[];
  dismissed: boolean;
}

let cache: { raw: string | null; value: DemoGuideState | null } = { raw: null, value: null };
const listeners = new Set<() => void>();

function parse(raw: string | null): DemoGuideState | null {
  try {
    return raw ? (JSON.parse(raw) as DemoGuideState) : null;
  } catch {
    return null;
  }
}

function read(): DemoGuideState | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (raw === cache.raw) return cache.value;
  cache = { raw, value: parse(raw) };
  return cache.value;
}

function write(state: DemoGuideState | null) {
  try {
    if (state) localStorage.setItem(KEY, JSON.stringify(state));
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: the guide simply does not show
  }
  listeners.forEach((l) => l());
}

/** Called right after the demo account is created, so the checklist opens on its workspace. */
export function startDemoGuide(workspaceId: string) {
  write({ workspaceId, done: [], dismissed: false });
}

export function toggleDemoStep(id: string) {
  const state = read();
  if (!state) return;
  const done = state.done.includes(id) ? state.done.filter((d) => d !== id) : [...state.done, id];
  write({ ...state, done });
}

export function dismissDemoGuide() {
  const state = read();
  if (state) write({ ...state, dismissed: true });
}

/** The checklist state for one workspace, or null when this is not the demo workspace or it was closed. */
export function useDemoGuide(workspaceId: string): DemoGuideState | null {
  const state = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      window.addEventListener('storage', listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', listener);
      };
    },
    read,
    () => null,
  );
  return state && state.workspaceId === workspaceId && !state.dismissed ? state : null;
}
