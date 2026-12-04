import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useSearch } from '../api/map';
import { NoteIcon, SearchIcon, TagIcon, TopicIcon } from '../components/icons';
import { Kbd, useDismiss } from '../components/ui';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useUiStore } from '../store/uiStore';
import { label, NODE_COLORS } from '../lib/format';

export default function SearchBox() {
  const { wid } = useWorkspaceInfo();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const { jumpToNode, focusTopic, setTagFilter } = useUiStore();
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrap, open, close);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  // "/" focuses the search, like most research tools
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (e.key === '/' && !typing) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const { data, isFetching } = useSearch(wid, query);
  const empty = data && data.nodes.length + data.notes.length + data.tags.length + data.topics.length === 0;

  const pick = (fn: () => void) => {
    fn();
    setOpen(false);
  };

  return (
    <div ref={wrap} className="relative w-full lg:w-64 xl:w-80">
      <SearchIcon size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-faint" />
      <input
        ref={input}
        type="search"
        aria-label="Search the map"
        placeholder="Search pages, notes, tags, topics"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        className="h-8 w-full rounded-lg border border-border bg-surface-2 pl-8.5 pr-9 text-[13px] text-fg placeholder:text-fg-subtle transition-[border-color,background-color,box-shadow] duration-150 hover:border-border-strong focus:border-accent focus:bg-surface focus:outline-none focus:ring-3 focus:ring-ring [&::-webkit-search-cancel-button]:hidden"
      />
      {!text && <span className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 md:block"><Kbd>/</Kbd></span>}
      {open && query.length >= 2 && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-[min(28rem,70vh)] overflow-y-auto rounded-xl border border-border bg-elevated p-1 text-sm shadow-pop animate-pop-in md:min-w-96">
          {isFetching && !data && <p className="px-3 py-3 text-[13px] text-fg-subtle">Searching...</p>}
          {empty && (
            <div className="px-3 py-6 text-center">
              <p className="text-[13px] font-medium text-fg">Nothing found</p>
              <p className="mt-0.5 text-xs text-fg-subtle">Try another word or a shorter phrase.</p>
            </div>
          )}
          {data && data.nodes.length > 0 && (
            <Group title="Nodes">
              {data.nodes.map((n) => (
                <Item key={n.id} onClick={() => pick(() => jumpToNode(n.id))}
                  icon={<span className="block h-2 w-2 rounded-full" style={{ background: NODE_COLORS[n.type] ?? 'var(--rg-fg-faint)' }} />}>
                  <span className="min-w-0 flex-1 truncate">{n.title}</span>
                  <span className="shrink-0 text-[11px] text-fg-subtle">{label(n.type)}</span>
                </Item>
              ))}
            </Group>
          )}
          {data && data.notes.length > 0 && (
            <Group title="Notes">
              {data.notes.map((n) => (
                <Item key={n.id} onClick={() => pick(() => jumpToNode(n.nodeId))} icon={<NoteIcon size={14} />}>
                  <span className="line-clamp-2">{n.body}</span>
                </Item>
              ))}
            </Group>
          )}
          {data && data.topics.length > 0 && (
            <Group title="Topics">
              {data.topics.map((t) => (
                <Item key={t.id} onClick={() => pick(() => focusTopic(t.id))} icon={<TopicIcon size={14} />}>{t.name}</Item>
              ))}
            </Group>
          )}
          {data && data.tags.length > 0 && (
            <Group title="Tags">
              {data.tags.map((t) => (
                <Item key={t.id} onClick={() => pick(() => setTagFilter(t.id))} icon={<TagIcon size={14} />}>{t.name}</Item>
              ))}
            </Group>
          )}
        </div>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="py-1 [&+&]:border-t [&+&]:border-border">
      <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-subtle">{title}</p>
      <ul>{children}</ul>
    </div>
  );
}

function Item({ onClick, icon, children }: { onClick: () => void; icon?: ReactNode; children: ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-fg transition-colors hover:bg-surface-2 focus-visible:bg-surface-2">
        {icon && <span className="flex w-4 shrink-0 justify-center text-fg-subtle">{icon}</span>}
        {children}
      </button>
    </li>
  );
}
