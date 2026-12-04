import { type FormEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { nodeBusy, useActions, useSubmitTask } from '../api/agents';
import {
  useAddNote, useCreateTag, useDeleteMany, useDeleteNote, useNode, useSetNodeTags, useTags, useUpdateNode, useUpdateNote,
} from '../api/map';
import type { Json, NodeDetail, Note, NoteKind, Tag, Topic } from '../api/types';
import { CloseIcon, ExternalIcon, PlusIcon, SparkleIcon, TrashIcon } from '../components/icons';
import { Badge, Button, ErrorText, Field, IconButton, Input, Modal, SectionTitle, Select, Skeleton, TextArea, type Tone } from '../components/ui';
import { NODE_COLORS } from '../lib/format';
import { label, timeAgo } from '../lib/format';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { toast } from '../store/toastStore';
import { useUiStore } from '../store/uiStore';
import { useUndoStore } from '../store/undoStore';

export default function NodeDrawer({ nodeId, topics }: { nodeId: string; topics: Topic[] }) {
  const { wid } = useWorkspaceInfo();
  const close = () => useUiStore.getState().openNode(null);
  const desktop = useMediaQuery('(min-width: 768px)');
  const node = useNode(wid, nodeId);
  const ref = useRef<HTMLElement>(null);
  useCloseOnOutsidePress(ref, nodeId, desktop);
  const body = node.data
    ? <NodeBody key={`${node.data.id}-${node.data.updatedAt}`} node={node.data} topics={topics} />
    : node.error ? <ErrorText error={node.error} /> : <DrawerSkeleton />;

  if (!desktop) {
    return <Modal title={node.data?.title ?? 'Node'} onClose={close}>{body}</Modal>;
  }
  return (
    <aside ref={ref} aria-label="Node details"
      className="absolute bottom-0 right-0 top-0 z-30 flex w-[400px] max-w-full flex-col border-l border-border bg-elevated shadow-pop animate-slide-in-right">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        {node.data ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-subtle">
            <span className="h-2 w-2 rounded-full" style={{ background: NODE_COLORS[node.data.type] }} />
            {label(node.data.type)}
          </span>
        ) : <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-subtle">Node</span>}
        <IconButton size="sm" aria-label="Close node details" onClick={close}><CloseIcon /></IconButton>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4">{body}</div>
    </aside>
  );
}

/**
 * A left press anywhere outside the drawer closes it. Presses on the open node itself are ignored so a double-click
 * there can toggle the drawer, and so are presses inside dialogs and menus opened from the drawer. */
function useCloseOnOutsidePress(ref: RefObject<HTMLElement | null>, nodeId: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (e.button !== 0 || !target || ref.current?.contains(target)) return;
      if (target.closest?.(`.react-flow__node[data-id="${CSS.escape(nodeId)}"], [role="dialog"], [role="menu"], [role="listbox"]`)) return;
      useUiStore.getState().openNode(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [ref, nodeId, enabled]);
}

function NodeBody({ node, topics }: { node: NodeDetail; topics: Topic[] }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const update = useUpdateNode(wid);
  const remove = useDeleteMany(wid);
  const summarise = useSubmitTask(wid);
  const actions = useActions(wid);
  const summarising = nodeBusy(actions.data, 'SUMMARISE', node.id);
  const [form, setForm] = useState({
    title: node.title, url: node.url ?? '', summary: node.summary ?? '', content: node.content ?? '',
  });
  const dirty = form.title !== node.title || form.url !== (node.url ?? '') || form.summary !== (node.summary ?? '')
    || form.content !== (node.content ?? '');
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const save = (e: FormEvent) => {
    e.preventDefault();
    update.mutate({ id: node.id, body: { ...form, url: form.url || undefined } });
  };

  return (
    <div className="space-y-6">
      <form className="space-y-3.5" onSubmit={save}>
        <Field label="Title"><Input value={form.title} onChange={set('title')} disabled={!canEdit} required /></Field>
        <Field label="Link">
          <Input value={form.url} onChange={set('url')} disabled={!canEdit} placeholder="https://..." />
          {node.url && (
            <a className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate text-xs font-medium text-accent-text hover:underline"
              href={node.url} target="_blank" rel="noreferrer"><ExternalIcon size={12} />Open link</a>
          )}
        </Field>
        <Field label="Summary"><TextArea rows={3} value={form.summary} onChange={set('summary')} disabled={!canEdit} /></Field>
        <Field label="Content"><TextArea rows={4} value={form.content} onChange={set('content')} disabled={!canEdit} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Topic">
            <Select aria-label="Topic" value={node.topicId ?? ''} disabled={!canEdit}
              onChange={(e) => update.mutate({ id: node.id, body: e.target.value ? { topicId: e.target.value } : { clearTopic: true } })}>
              <option value="">No topic</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          <Field label="Importance">
            <Select aria-label="Importance" value={node.importance} disabled={!canEdit}
              onChange={(e) => update.mutate({ id: node.id, body: { importance: Number(e.target.value) } })}>
              {[0, 1, 2, 3, 4, 5].map((i) => <option key={i} value={i}>{i}</option>)}
            </Select>
          </Field>
        </div>
        <ErrorText error={update.error} />
        {canEdit && (
          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" disabled={!dirty} loading={update.isPending}>Save changes</Button>
            {dirty && <span className="text-xs text-fg-subtle animate-fade-in">Unsaved changes</span>}
          </div>
        )}
      </form>

      <TagPicker node={node} />
      <Metadata node={node} />
      <Notes node={node} />

      {canEdit && (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button variant="secondary" size="sm" disabled={summarise.isPending || summarising}
            onClick={() => summarise.mutate({ taskType: 'SUMMARISE', nodeIds: [node.id] })}>
            <SparkleIcon size={14} />
            {summarising ? 'Reader is summarising…' : 'Summarise with Reader'}
          </Button>
          <Button variant="ghost" size="sm" className="text-danger-text! hover:bg-danger-soft!" onClick={() => {
            useUiStore.getState().selectNode(null);
            // the drawer closes straight away, so the outcome is told in a toast
            remove.mutate({ nodeIds: [node.id], edgeIds: [] }, {
              onSuccess: () => toast.success(`Deleted "${node.title}"`, { label: 'Undo', onClick: () => void useUndoStore.getState().undo() }),
              onError: (e) => toast.error('Could not delete the node', e),
            });
          }}><TrashIcon size={14} />Delete node</Button>
          <ErrorText error={summarise.error} />
        </div>
      )}
      <p className="text-xs text-fg-subtle">Created {timeAgo(node.createdAt)}, changed {timeAgo(node.updatedAt)}</p>
    </div>
  );
}

function TagPicker({ node }: { node: NodeDetail }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const tags = useTags(wid);
  const setTags = useSetNodeTags(wid);
  const createTag = useCreateTag(wid);
  const [name, setName] = useState('');
  const current = new Set(node.tags.map((t) => t.id));

  const toggle = (tag: Tag) => {
    const next = current.has(tag.id) ? [...current].filter((id) => id !== tag.id) : [...current, tag.id];
    setTags.mutate({ id: node.id, tagIds: next });
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    createTag.mutate({ name: name.trim() }, {
      onSuccess: (tag) => {
        setName('');
        setTags.mutate({ id: node.id, tagIds: [...current, tag.id] });
      },
    });
  };

  return (
    <section>
      <SectionTitle>Tags</SectionTitle>
      <div className="flex flex-wrap gap-1.5">
        {(tags.data ?? []).map((t) => (
          <button key={t.id} type="button" disabled={!canEdit} onClick={() => toggle(t)} aria-pressed={current.has(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors disabled:cursor-default ${current.has(t.id) ? 'border-accent/40 bg-accent-soft text-accent-text' : 'border-border text-fg-subtle enabled:hover:border-border-strong enabled:hover:text-fg'}`}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: t.color ?? 'var(--rg-fg-faint)' }} />
            {t.name}
          </button>
        ))}
        {tags.data?.length === 0 && <span className="text-xs text-fg-subtle">No tags in this workspace yet.</span>}
      </div>
      {canEdit && (
        <form className="mt-2 flex gap-2" onSubmit={add}>
          <Input aria-label="New tag" placeholder="New tag" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={!name.trim()} loading={createTag.isPending}>Add</Button>
        </form>
      )}
      <ErrorText error={setTags.error ?? createTag.error} />
    </section>
  );
}

function Metadata({ node }: { node: NodeDetail }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const update = useUpdateNode(wid);
  const [rows, setRows] = useState<[string, string][]>(() =>
    Object.entries(node.metadata ?? {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const [dirty, setDirty] = useState(false);
  const change = (i: number, col: 0 | 1, value: string) => {
    setRows(rows.map((r, j) => (j === i ? (col === 0 ? [value, r[1]] : [r[0], value]) : r)));
    setDirty(true);
  };
  const save = () => {
    const metadata: Json = {};
    for (const [k, v] of rows) {
      if (k.trim()) {
        try {
          metadata[k.trim()] = v.trim().startsWith('{') || v.trim().startsWith('[') ? JSON.parse(v) : v;
        } catch {
          metadata[k.trim()] = v;
        }
      }
    }
    update.mutate({ id: node.id, body: { metadata } }, { onSuccess: () => setDirty(false) });
  };

  return (
    <section>
      <SectionTitle>Metadata</SectionTitle>
      {rows.length === 0 && !canEdit && <p className="text-xs text-fg-subtle">None</p>}
      {rows.length === 0 && canEdit && <p className="mb-2 text-xs text-fg-subtle">No fields yet. Add authors, year, venue or anything else.</p>}
      <div className="space-y-1.5">
        {rows.map(([k, v], i) => (
          <div key={i} className="flex gap-1">
            <Input aria-label="Key" className="w-32 shrink-0 font-medium" value={k} disabled={!canEdit} onChange={(e) => change(i, 0, e.target.value)} />
            <Input aria-label="Value" value={v} disabled={!canEdit} onChange={(e) => change(i, 1, e.target.value)} />
            {canEdit && (
              <IconButton aria-label="Remove field" onClick={() => {
                setRows(rows.filter((_, j) => j !== i));
                setDirty(true);
              }}><CloseIcon size={15} /></IconButton>
            )}
          </div>
        ))}
      </div>
      {canEdit && (
        <div className="mt-2 flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setRows([...rows, ['', '']])}><PlusIcon size={14} />Add field</Button>
          <Button size="sm" disabled={!dirty} loading={update.isPending} onClick={save}>Save metadata</Button>
        </div>
      )}
      <ErrorText error={update.error} />
    </section>
  );
}

function Notes({ node }: { node: NodeDetail }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const add = useAddNote(wid);
  const [kind, setKind] = useState<NoteKind>('NOTE');
  const [body, setBody] = useState('');
  const [quote, setQuote] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate({ nodeId: node.id, kind, body: body.trim(), quote: kind === 'HIGHLIGHT' ? quote.trim() || undefined : undefined }, {
      onSuccess: () => {
        setBody('');
        setQuote('');
      },
    });
  };

  return (
    <section>
      <SectionTitle aside={<span className="text-xs tabular-nums text-fg-subtle">{node.notes.length}</span>}>Notes</SectionTitle>
      {node.notes.length === 0 && <p className="text-xs text-fg-subtle">No notes yet.</p>}
      <ul className="space-y-2">
        {node.notes.map((n) => <NoteItem key={n.id} note={n} />)}
      </ul>
      {canEdit && (
        <form className="mt-3 space-y-2 rounded-xl border border-border bg-surface-2/60 p-3" onSubmit={submit}>
          <Select aria-label="Note kind" value={kind} onChange={(e) => setKind(e.target.value as NoteKind)}>
            <option value="NOTE">Note</option>
            <option value="HIGHLIGHT">Highlight</option>
            <option value="COMMENT">Comment</option>
          </Select>
          {kind === 'HIGHLIGHT' && (
            <TextArea aria-label="Quoted text" rows={2} placeholder="The passage you highlight" value={quote}
              onChange={(e) => setQuote(e.target.value)} />
          )}
          <TextArea aria-label="Note text" rows={2} placeholder="Write a note" value={body} onChange={(e) => setBody(e.target.value)} />
          <ErrorText error={add.error} />
          <Button type="submit" size="sm" disabled={!body.trim()} loading={add.isPending}>Add note</Button>
        </form>
      )}
    </section>
  );
}

const kindTone: Record<string, Tone> = { NOTE: 'neutral', HIGHLIGHT: 'warning', COMMENT: 'info' };

function NoteItem({ note }: { note: Note }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const update = useUpdateNote(wid);
  const remove = useDeleteNote(wid);
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(note.body);
  return (
    <li className="group rounded-xl border border-border bg-surface p-3 text-sm">
      <div className="mb-1.5 flex items-center justify-between text-[11px] text-fg-subtle">
        <Badge tone={kindTone[note.kind] ?? 'neutral'}>{label(note.kind)}</Badge>
        <span>{timeAgo(note.createdAt)}</span>
      </div>
      {note.quote && <blockquote className="mb-1.5 rounded-r-md border-l-2 border-warning bg-warning-soft py-1 pl-2.5 pr-2 text-[13px] italic text-fg-muted">{note.quote}</blockquote>}
      {editing ? (
        <div className="space-y-1">
          <TextArea aria-label="Edit note" rows={2} value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex gap-1">
            <Button size="xs" disabled={!body.trim()} onClick={() => update.mutate({ id: note.id, nodeId: note.nodeId, body: body.trim() },
              { onSuccess: () => setEditing(false) })}>Save</Button>
            <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap leading-relaxed text-fg">{note.body}</p>
      )}
      {canEdit && !editing && (
        <div className="mt-2 flex gap-3 text-xs font-medium">
          <button type="button" className="text-fg-subtle transition-colors hover:text-accent-text" onClick={() => setEditing(true)}>Edit</button>
          <button type="button" className="text-fg-subtle transition-colors hover:text-danger-text" onClick={() => remove.mutate({ id: note.id, nodeId: note.nodeId })}>Delete</button>
        </div>
      )}
      <ErrorText error={update.error ?? remove.error} />
    </li>
  );
}

function DrawerSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
