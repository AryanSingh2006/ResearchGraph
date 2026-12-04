import { type ReactNode, useMemo, useState } from 'react';
import { type MapSnapshot, NODE_TYPES, type NodeSummary, type Tag } from '../api/types';
import { ListIcon } from '../components/icons';
import TypeTile from '../components/TypeTile';
import { EmptyState, Select } from '../components/ui';
import { label, timeAgo } from '../lib/format';
import { useUiStore } from '../store/uiStore';
import { Importance } from './nodes';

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
      <div className="grid shrink-0 grid-cols-2 gap-x-2 gap-y-2.5 border-b border-border bg-surface px-3 py-2.5 md:flex md:flex-wrap md:items-center md:gap-x-4">
        <FilterField label="Type">
          <Select value={filter.type} onChange={set('type')} className="h-11! text-body md:h-8! md:text-body-sm! md:w-36">
            <option value="">All types</option>
            {NODE_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </Select>
        </FilterField>
        <FilterField label="Topic">
          <Select value={filter.topicId} onChange={set('topicId')} className="h-11! text-body md:h-8! md:text-body-sm! md:w-44">
            <option value="">All topics</option>
            <option value="none">No topic</option>
            {map.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </FilterField>
        <FilterField label="Tag">
          <Select value={filter.tagId} onChange={set('tagId')} className="h-11! text-body md:h-8! md:text-body-sm! md:w-36">
            <option value="">All tags</option>
            {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </FilterField>
        <FilterField label="Sort by">
          <Select value={filter.sort} onChange={set('sort')} className="h-11! text-body md:h-8! md:text-body-sm! md:w-40">
            <option value="updated">Recently changed</option>
            <option value="title">Title</option>
            <option value="importance">Importance</option>
          </Select>
        </FilterField>
        <p className="col-span-2 text-caption tabular-nums text-fg-subtle md:col-span-1 md:ml-auto">{rows.length} of {map.nodes.length} nodes</p>
      </div>
      {rows.length === 0 ? (
        <EmptyState className="flex-1" icon={<ListIcon size={20} />} title={map.nodes.length ? 'No nodes match these filters' : 'The map is empty'}>
          {map.nodes.length ? 'Change or clear a filter to see more.' : 'Add a node, or load the Dropout sample from the menu.'}
        </EmptyState>
      ) : (
        <ul className="grid flex-1 auto-rows-min gap-3 overflow-y-auto p-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {rows.map((n) => {
            const active = selection.includes(n.id);
            return (
              <li key={n.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  // Ctrl / Cmd / Shift click picks several, as on the canvas
                  onClick={(e) => (e.ctrlKey || e.metaKey || e.shiftKey ? toggleSelected(n.id) : selectNode(n.id))}
                  className={`flex h-full w-full gap-3 rounded-xl border bg-surface p-3.5 text-left transition-[background-color,border-color,box-shadow] duration-150 ${active ? 'border-accent ring-3 ring-ring' : 'border-border hover:border-border-strong hover:bg-surface-2'}`}
                >
                  <TypeTile type={n.type} />
                  <div className="min-w-0 flex-1">
                    <p className="text-node-title text-fg">{n.title}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-caption text-fg-subtle">
                      <span className="truncate">{[label(n.type), n.topicId && topicName.get(n.topicId), timeAgo(n.updatedAt)].filter(Boolean).join(' · ')}</span>
                      <Importance value={n.importance} />
                    </p>
                    {n.summary && <p className="mt-2 line-clamp-2 text-body-sm text-fg-muted">{n.summary}</p>}
                    {n.tagIds.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {n.tagIds.map((id) => tagById.get(id)).filter(Boolean).map((t) => (
                          <span key={t!.id} className="inline-flex h-5 items-center gap-1 rounded-full bg-surface-2 px-2 text-micro text-fg-muted ring-1 ring-inset ring-border">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: t!.color ?? 'var(--rg-fg-faint)' }} />
                            {t!.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** A filter with its name shown beside it on wide screens and above it on phones. */
function FilterField({ label: name, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 md:flex-row md:items-center md:gap-2">
      <span className="text-caption text-fg-subtle">{name}</span>
      {children}
    </label>
  );
}
