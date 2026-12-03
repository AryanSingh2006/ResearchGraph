/** Query keys in one place, so the live feed and the mutations invalidate the same things. */
export const keys = {
  workspaces: ['workspaces'] as const,
  workspace: (wid: string) => ['workspace', wid] as const,
  map: (wid: string) => ['map', wid] as const,
  node: (wid: string, nid: string) => ['node', wid, nid] as const,
  tags: (wid: string) => ['tags', wid] as const,
  search: (wid: string, q: string) => ['search', wid, q] as const,
  agents: (wid: string) => ['agents', wid] as const,
  actions: (wid: string) => ['actions', wid] as const,
  experiments: (wid: string) => ['experiments', wid] as const,
  experiment: (wid: string, xid: string) => ['experiment', wid, xid] as const,
  run: (wid: string, rid: string) => ['run', wid, rid] as const,
  suggestions: (wid: string, xid: string) => ['suggestions', wid, xid] as const,
  templates: ['templates'] as const,
  memory: (wid: string) => ['memory', wid] as const,
};
