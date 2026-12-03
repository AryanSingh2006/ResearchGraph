import { useMemo, useState } from 'react';
import { type MapSnapshot, NODE_TYPES, type NodeSummary, type Tag } from '../api/types';
import { ListIcon } from '../components/icons';
import { EmptyState, Select } from '../components/ui';
import { Importance } from './nodes';
import { label, NODE_COLORS, timeAgo } from '../lib/format';
import { useUiStore } from '../store/uiStore';

export type SortKey = 'updated' | 'title' | 'importance';

export interface ListFilter {
  type: string;
  topicId: string;
  tagId: string;
  sort: SortKey;
}

export function filterNodes(nodes: NodeSummary[], f: ListFilter): NodeSummary[] {
  const result = nodes.filter((n) =>
    (!f.type || n.type === f.type)
    && (!f.topicId || (f.topicId === 'none' ? !n.topicId : n.topicId === f.topicId))
    && (!f.tagId || n.tagIds.includes(f.tagId)));
  const compare: Record<SortKey, (a: NodeSummary, b: NodeSummary) => number> = {
    updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
    importance: (a, b) => b.importance - a.importance || a.title.localeCompare(b.title),
  };
  return [...result].sort(compare[f.sort]);
}

export default function ListView({ map, tags }: { map: MapSnapshot; tags: Tag[] }) {
  const tagFilter = useUiStore((s) => s.tagFilter);
  const selectNode = useUiStore((s) => s.selectNode);
  const toggleSelected = useUiStore((s) => s.toggleSelected);
  const selection = useUiStore((s) => s.selection);
  const [filter, setFilter] = useState<ListFilter>({ type: '', topicId: '', tagId: tagFilter ?? '', sort: 'updated' });
  const [prevTag, setPrevTag] = useState(tagFilter);
  if (prevTag !== tagFilter) {
    setPrevTag(tagFilter);
    setFilter({ ...filter, tagId: tagFilter ?? '' });
  }
  const rows = useMemo(() => filterNodes(map.nodes, filter), [map.nodes, filter]);
  const topicName = new Map(map.topics.map((t) => [t.id, t.name]));
  const tagById = new Map(tags.map((t) => [t.id, t]));
  const set = (key: keyof ListFilter) => (e: { target: { value: string } }) => setFilter({ ...filter, [key]: e.target.value });

  return (
    <div className="flex h-full flex-col">
      <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-border bg-surface px-3 py-2.5 md:flex md:flex-wrap md:items-center">
        <Select aria-label="Filter by type" value={filter.type} onChange={set('type')} className="h-8! text-[13px] md:w-36">
          <option value="">All types</option>
          {NODE_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
        </Select>
        <Select aria-label="Filter by topic" value={filter.topicId} onChange={set('topicId')} className="h-8! text-[13px] md:w-44">
          <option value="">All topics</option>
          <option value="none">No topic</option>
          {map.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <Select aria-label="Filter by tag" value={filter.tagId} onChange={set('tagId')} className="h-8! text-[13px] md:w-36">
          <option value="">All tags</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <Select aria-label="Sort" value={filter.sort} onChange={set('sort')} className="h-8! text-[13px] md:w-40">
          <option value="updated">Recently changed</option>
          <option value="title">Title</option>
          <option value="importance">Importance</option>
        </Select>
        <p className="col-span-2 text-xs tabular-nums text-fg-subtle md:col-span-1 md:ml-auto">{rows.length} of {map.nodes.length} nodes</p>
      </div>
      {rows.length === 0 ? (
        <EmptyState className="flex-1" icon={<ListIcon size={20} />} title={map.nodes.length ? 'No nodes match these filters' : 'The map is empty'}>
          {map.nodes.length ? 'Change or clear a filter to see more.' : 'Add a node, or load the Dropout sample from the menu.'}
        </EmptyState>
      ) : (
        <ul className="grid flex-1 auto-rows-min gap-3 overflow-y-auto p-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {rows.map((n) => {
            const active = selection.includes(n.id);
            const colour = NODE_COLORS[n.type] ?? '#94a3b8';
            return (
              <li key={n.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  // Ctrl / Cmd / Shift click picks several, as on the canvas
                  onClick={(e) => (e.ctrlKey || e.metaKey || e.shiftKey ? toggleSelected(n.id) : selectNode(n.id))}
                  className={`relative h-full w-full overflow-hidden rounded-xl border bg-surface p-3.5 pl-4 text-left transition-all duration-150 ${active ? 'border-accent shadow-card ring-3 ring-ring' : 'border-border shadow-xs hover:-translate-y-px hover:border-border-strong hover:shadow-card'}`}
                >
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{ background: colour }} />
                  <div className="flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="font-semibold uppercase tracking-[0.06em]" style={{ color: colour }}>{label(n.type)}</span>
                      {n.topicId && <span className="truncate">/ {topicName.get(n.topicId) ?? ''}</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-2"><Importance value={n.importance} />{timeAgo(n.updatedAt)}</span>
                  </div>
                  <p className="mt-1.5 font-medium leading-snug text-fg">{n.title}</p>
                  {n.summary && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-fg-subtle">{n.summary}</p>}
                  {n.tagIds.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {n.tagIds.map((id) => tagById.get(id)).filter(Boolean).map((t) => (
                        <span key={t!.id} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-px text-[11px] text-fg-muted ring-1 ring-inset ring-border">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: t!.color ?? 'var(--rg-fg-faint)' }} />
                          {t!.name}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
