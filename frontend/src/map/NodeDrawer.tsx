import { type FormEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { nodeBusy, useActions, useSubmitTask } from '../api/agents';
import {
  useAddNote, useCreateTag, useDeleteMany, useDeleteNote, useNode, useSetNodeTags, useTags, useUpdateNode, useUpdateNote,
} from '../api/map';
import type { Json, NodeDetail, Note, NoteKind, Tag, Topic } from '../api/types';
import { CloseIcon, ExternalIcon, PlusIcon, SparkleIcon, TrashIcon } from '../components/icons';
import { Badge, Button, ErrorText, Field, IconButton, Input, Modal, SectionTitle, Select, Skeleton, TextArea, type Tone } from '../components/ui';
import TypeTile from '../components/TypeTile';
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
    ? <NodeBody key={node.data.id} node={node.data} topics={topics} />
    : node.error ? <div className="p-4"><ErrorText error={node.error} /></div> : <DrawerSkeleton />;
  const typeName = node.data ? label(node.data.type) : 'Node';

  if (!desktop) {
    return (
      <Modal title={typeName} icon={node.data && <TypeTile type={node.data.type} />} onClose={close} flush>
        {body}
      </Modal>
    );
  }
  return (
    <aside ref={ref} aria-label="Node details"
      className="absolute bottom-0 right-0 top-0 z-30 flex w-[400px] max-w-full flex-col border-l border-border bg-surface animate-slide-in-right">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border pl-4 pr-3">
        {node.data && <TypeTile type={node.data.type} />}
        <span className="min-w-0 flex-1 truncate text-label text-fg-muted">{typeName}</span>
        {node.data?.url && (
          <a href={node.data.url} target="_blank" rel="noreferrer" aria-label="Open link in a new tab" title="Open link"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <ExternalIcon />
          </a>
        )}
        <IconButton size="sm" aria-label="Close node details" onClick={close}><CloseIcon /></IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{body}</div>
    </aside>
  );
}

/** True while the open node has edits that are not saved; read by the outside-press handler and the unload guard. */
const unsaved = { current: false };

/**
 * A left press anywhere outside the drawer closes it, unless the form has unsaved edits: then the drawer stays and
 * says so, and only Cancel, Save or the close button end the edit. Presses on the open node itself are ignored so a double-click
 * there can toggle the drawer, and so are presses inside dialogs and menus opened from the drawer. */
function useCloseOnOutsidePress(ref: RefObject<HTMLElement | null>, nodeId: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (e.button !== 0 || !target || ref.current?.contains(target)) return;
      if (target.closest?.(`.react-flow__node[data-id="${CSS.escape(nodeId)}"], [role="dialog"], [role="menu"], [role="listbox"]`)) return;
      if (unsaved.current) {
        toast.info('Save or cancel your changes first');
        return;
      }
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
  useEffect(() => {
    unsaved.current = dirty;
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      unsaved.current = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const reset = () => setForm({ title: node.title, url: node.url ?? '', summary: node.summary ?? '', content: node.content ?? '' });
  // a change saved elsewhere (topic, importance, an agent's summary) shows here, but never replaces an edit in progress
  const seen = useRef(node.updatedAt);
  useEffect(() => {
    if (seen.current === node.updatedAt) return;
    seen.current = node.updatedAt;
    if (!unsaved.current) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.updatedAt]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    update.mutate({ id: node.id, body: { ...form, url: form.url || undefined } });
  };

  const formId = `node-form-${node.id}`;
  return (
    <>
      <div className="space-y-6 p-4">
        <form id={formId} className="space-y-4" onSubmit={save}>
          <Field label="Title"><Input value={form.title} onChange={set('title')} disabled={!canEdit} required /></Field>
          <Field label="Link">
            <Input type="url" inputMode="url" autoComplete="off" spellCheck={false} value={form.url} onChange={set('url')} disabled={!canEdit} placeholder="https://…" />
            {node.url && (
              <a className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate text-caption font-medium text-accent-text hover:underline"
                href={node.url} target="_blank" rel="noreferrer"><ExternalIcon size={12} />Open link</a>
            )}
          </Field>
          <Field label="Summary"><TextArea rows={3} value={form.summary} onChange={set('summary')} disabled={!canEdit} /></Field>
          <Field label="Content"><TextArea rows={5} value={form.content} onChange={set('content')} disabled={!canEdit} /></Field>
          <div className="grid grid-cols-2 gap-3">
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
        </form>

        <TagPicker node={node} />
        <Metadata node={node} />
        <Notes node={node} />

        {canEdit && (
          <section className="flex flex-wrap gap-2 border-t border-border pt-4">
            <h2 className="sr-only">Actions</h2>
            <Button variant="secondary" size="sm" disabled={summarise.isPending || summarising}
              onClick={() => summarise.mutate({ taskType: 'SUMMARISE', nodeIds: [node.id] })}>
              <SparkleIcon size={14} />
              {summarising ? 'Reader is summarising…' : 'Summarise with Reader'}
            </Button>
            <Button variant="ghost" size="sm" className="text-error-text! hover:bg-error-soft!" onClick={() => {
              useUiStore.getState().selectNode(null);
              // the drawer closes straight away, so the outcome is told in a toast
              remove.mutate({ nodeIds: [node.id], edgeIds: [] }, {
                onSuccess: () => toast.success(`Deleted "${node.title}"`, { label: 'Undo', onClick: () => void useUndoStore.getState().undo() }),
                onError: (e) => toast.error('Could not delete the node', e),
              });
            }}><TrashIcon size={14} />Delete node</Button>
            <ErrorText error={summarise.error} />
          </section>
        )}
        <p className="text-caption text-fg-subtle">Created {timeAgo(node.createdAt)}, changed {timeAgo(node.updatedAt)}</p>
      </div>
      {canEdit && (
        <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2 border-t border-border bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {dirty && <span className="mr-auto text-caption text-fg-subtle animate-fade-in">Unsaved changes</span>}
          <Button variant="ghost" size="sm" disabled={!dirty || update.isPending} onClick={reset}>Cancel</Button>
          <Button type="submit" form={formId} size="sm" disabled={!dirty} loading={update.isPending}>Save changes</Button>
        </div>
      )}
    </>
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
            className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-caption transition-colors disabled:cursor-default ${current.has(t.id) ? 'border-accent/40 bg-accent-soft text-accent-text' : 'border-border text-fg-subtle enabled:hover:border-border-strong enabled:hover:text-fg'}`}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: t.color ?? 'var(--rg-fg-faint)' }} />
            {t.name}
          </button>
        ))}
        {tags.data?.length === 0 && <span className="text-body-sm text-fg-subtle">No tags in this workspace yet.</span>}
      </div>
      {canEdit && (
        <form className="mt-2 flex gap-2" onSubmit={add}>
          <Input aria-label="New tag" placeholder="New tag" maxLength={100} autoComplete="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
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
  const metadataJson = JSON.stringify(node.metadata ?? {});
  useEffect(() => {
    if (dirty) return;
    setRows(Object.entries(node.metadata ?? {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadataJson]);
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
      {rows.length === 0 && <p className="text-body-sm text-fg-subtle">{canEdit ? 'No fields yet. Add authors, year, venue or anything else.' : 'None'}</p>}
      {canEdit ? (
        <div className="space-y-2">
          {rows.map(([k, v], i) => (
            <div key={i} className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] gap-2">
              <Input aria-label="Key" className="text-body-sm!" autoComplete="off" spellCheck={false} value={k} onChange={(e) => change(i, 0, e.target.value)} />
              <Input aria-label="Value" className="font-mono text-mono-sm!" autoComplete="off" value={v} onChange={(e) => change(i, 1, e.target.value)} />
              <IconButton aria-label="Remove field" onClick={() => {
                setRows(rows.filter((_, j) => j !== i));
                setDirty(true);
              }}><CloseIcon size={16} /></IconButton>
            </div>
          ))}
        </div>
      ) : rows.length > 0 && (
        <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5">
          {rows.map(([k, v], i) => (
            <div key={i} className="contents">
              <dt className="truncate text-caption text-fg-subtle">{k}</dt>
              <dd className="min-w-0 break-words font-mono text-mono-sm text-fg-muted">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {canEdit && (
        <div className="mt-3 flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => setRows([...rows, ['', '']])}><PlusIcon size={14} />Add field</Button>
          <Button variant="secondary" size="sm" disabled={!dirty} loading={update.isPending} onClick={save}>Save metadata</Button>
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
      <SectionTitle aside={<span className="text-caption tabular-nums text-fg-subtle">{node.notes.length}</span>}>Notes and highlights</SectionTitle>
      {node.notes.length === 0 && <p className="text-body-sm text-fg-subtle">No notes yet.</p>}
      <ul className="space-y-2">
        {node.notes.map((n) => <NoteItem key={n.id} note={n} />)}
      </ul>
      {canEdit && (
        <form className="mt-3 space-y-2" onSubmit={submit}>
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
          <div className="flex justify-end">
            <Button type="submit" variant="secondary" size="sm" disabled={!body.trim()} loading={add.isPending}>Add note</Button>
          </div>
        </form>
      )}
    </section>
  );
}

const kindTone: Record<string, Tone> = { NOTE: 'neutral', HIGHLIGHT: 'warning', COMMENT: 'running' };

function NoteItem({ note }: { note: Note }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const update = useUpdateNote(wid);
  const remove = useDeleteNote(wid);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [body, setBody] = useState(note.body);
  return (
    <li className="group rounded-lg border border-border p-3">
      <div className="mb-1.5 flex items-center justify-between text-caption text-fg-subtle">
        <Badge tone={kindTone[note.kind] ?? 'neutral'}>{label(note.kind)}</Badge>
        <span>{timeAgo(note.createdAt)}</span>
      </div>
      {note.quote && <blockquote className="mb-2 border-l-2 border-warning pl-3 text-body-sm italic text-fg-muted">{note.quote}</blockquote>}
      {editing ? (
        <div className="space-y-2">
          <TextArea aria-label="Edit note" rows={2} value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex gap-2">
            <Button size="xs" disabled={!body.trim()} onClick={() => update.mutate({ id: note.id, nodeId: note.nodeId, body: body.trim() },
              { onSuccess: () => setEditing(false) })}>Save</Button>
            <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap text-body-sm text-fg">{note.body}</p>
      )}
      {canEdit && !editing && !confirming && (
        <div className="mt-2 flex gap-3 text-caption font-medium">
          <button type="button" className="text-fg-subtle transition-colors hover:text-accent-text" onClick={() => setEditing(true)}>Edit</button>
          <button type="button" className="text-fg-subtle transition-colors hover:text-error-text" onClick={() => setConfirming(true)}>Delete</button>
        </div>
      )}
      {confirming && (
        <div className="mt-2 flex items-center gap-2 text-caption">
          <span className="mr-auto text-fg-muted">Delete this note?</span>
          <Button size="xs" variant="ghost" onClick={() => setConfirming(false)}>Keep</Button>
          <Button size="xs" variant="danger" loading={remove.isPending}
            onClick={() => remove.mutate({ id: note.id, nodeId: note.nodeId }, { onSettled: () => setConfirming(false) })}>Delete note</Button>
        </div>
      )}
      <ErrorText error={update.error ?? remove.error} />
    </li>
  );
}

function DrawerSkeleton() {
  return (
    <div className="space-y-4 p-4" aria-hidden="true">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
