import { useSyncExternalStore } from 'react';

const KEY = 'rg.demoGuide';

export const DEMO_STEPS = [
  { id: 'map', title: 'Open a node', hint: 'Double-click a node on the map to read what is in it.' },
  { id: 'link', title: 'Link two nodes', hint: 'Drag from the dot on one node onto another node.' },
  { id: 'approve', title: 'Approve the experiment', hint: 'Open Approvals in the agents panel. Nothing runs until you approve it.' },
  { id: 'result', title: 'Read the result', hint: 'Open the experiment and compare the reported and obtained numbers.' },
  { id: 'share', title: 'Share a read-only link', hint: 'Open More, choose Share, then create a link.' },
] as const;

export type DemoStepId = (typeof DEMO_STEPS)[number]['id'];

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

/**
 * Ticks a step. Called from the places where the real action happens (opening a node, creating a link, approving,
 * reading a finished run, creating a share link), so it does nothing when no demo is running.
 */
export function completeDemoStep(id: DemoStepId) {
  const state = read();
  if (!state || state.dismissed || state.done.includes(id)) return;
  write({ ...state, done: [...state.done, id] });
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
