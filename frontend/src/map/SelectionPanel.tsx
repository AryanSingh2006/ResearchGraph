import { type FormEvent, useState } from 'react';
import { useSubmitTask } from '../api/agents';
import {
  useCreateEdge, useCreateTag, useCreateTopic, useDeleteMany, useSetNodeTags, useTags, useUpdateNodes,
} from '../api/map';
import type { MapSnapshot, NodeSummary, TaskType } from '../api/types';
import { CloseIcon, GroupIcon, LinkIcon, SparkleIcon, TagIcon, TrashIcon } from '../components/icons';
import { Button, ErrorText, IconButton, Input, Modal, SectionTitle, Select } from '../components/ui';
import { label, NODE_COLORS } from '../lib/format';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { toast } from '../store/toastStore';
import { useUiStore } from '../store/uiStore';
import { useUndoStore } from '../store/undoStore';

export const LINK_TYPES = ['RELATED', 'SUPPORTS', 'CONTRADICTS', 'EXTENDS', 'USES', 'CITES'];
const NEW_TOPIC = '__new';

/** Shown instead of the node drawer when several nodes are selected: only what works on a group of nodes. */
export default function SelectionPanel({ ids, map }: { ids: string[]; map: MapSnapshot }) {
  const desktop = useMediaQuery('(min-width: 768px)');
  const clear = () => useUiStore.getState().setSelection([]);
  const byId = new Map(map.nodes.map((n) => [n.id, n]));
  const nodes = ids.map((id) => byId.get(id)).filter((n): n is NodeSummary => !!n);
  const title = `${nodes.length} nodes selected`;
  const body = <SelectionBody nodes={nodes} map={map} />;

  if (!desktop) {
    return <Modal title={title} onClose={clear}>{body}</Modal>;
  }
  return (
    <aside aria-label="Selected nodes"
      className="absolute bottom-0 right-0 top-0 z-30 flex w-[360px] max-w-full flex-col border-l border-border bg-elevated shadow-pop animate-slide-in-right">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <span className="text-sm font-semibold text-fg">{title}</span>
        <IconButton size="sm" aria-label="Clear selection" title="Clear selection (Esc)" onClick={clear}><CloseIcon /></IconButton>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4">{body}</div>
    </aside>
  );
}

function SelectionBody({ nodes, map }: { nodes: NodeSummary[]; map: MapSnapshot }) {
  const { canEdit } = useWorkspaceInfo();
  const ids = nodes.map((n) => n.id);
  return (
    <div className="space-y-6">
      <section>
        <ul className="space-y-1" aria-label="Selected">
          {nodes.map((n) => (
            <li key={n.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: NODE_COLORS[n.type] }} />
              <button type="button" className="min-w-0 flex-1 truncate text-left text-sm text-fg hover:underline"
                title="Open only this node" onClick={() => useUiStore.getState().selectNode(n.id)}>{n.title}</button>
              <button type="button" aria-label={`Unselect ${n.title}`} title="Take out of the selection"
                className="shrink-0 text-fg-faint opacity-0 transition-opacity hover:text-fg group-hover:opacity-100 focus:opacity-100"
                onClick={() => useUiStore.getState().toggleSelected(n.id)}><CloseIcon size={13} /></button>
            </li>
          ))}
        </ul>
      </section>
      {canEdit ? (
        <>
          <TopicSection nodes={nodes} map={map} />
          <LinkSection nodes={nodes} map={map} />
          <TagSection nodes={nodes} />
          <ImportanceSection ids={ids} />
          <AgentSection ids={ids} />
          <DeleteSection ids={ids} />
        </>
      ) : (
        <p className="text-xs text-fg-subtle">Editors and the owner can group, link, tag or delete these nodes.</p>
      )}
    </div>
  );
}

function TopicSection({ nodes, map }: { nodes: NodeSummary[]; map: MapSnapshot }) {
  const { wid } = useWorkspaceInfo();
  const update = useUpdateNodes(wid);
  const createTopic = useCreateTopic(wid);
  const [choice, setChoice] = useState(map.topics.length ? map.topics[0].id : NEW_TOPIC);
  const [name, setName] = useState('');
  const ids = nodes.map((n) => n.id);
  const inTopic = nodes.filter((n) => n.topicId).map((n) => n.id);

  const group = (e: FormEvent) => {
    e.preventDefault();
    if (choice !== NEW_TOPIC) {
      update.mutate({ ids, topicId: choice });
      return;
    }
    createTopic.mutate({ name: name.trim() }, {
      onSuccess: (topic) => {
        setName('');
        update.mutate({ ids, topicId: topic.id });
      },
    });
  };

  return (
    <section>
      <SectionTitle>Group</SectionTitle>
      <form className="space-y-2" onSubmit={group}>
        <Select aria-label="Topic for the selected nodes" value={choice} onChange={(e) => setChoice(e.target.value)}>
          {map.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          <option value={NEW_TOPIC}>New topic...</option>
        </Select>
        {choice === NEW_TOPIC && (
          <Input aria-label="New topic name" placeholder="Topic name" maxLength={120} value={name}
            onChange={(e) => setName(e.target.value)} />
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={choice === NEW_TOPIC && !name.trim()}
            loading={update.isPending || createTopic.isPending}>
            <GroupIcon size={14} />{choice === NEW_TOPIC ? 'Group as new topic' : 'Move into topic'}
          </Button>
          {inTopic.length > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => update.mutate({ ids: inTopic, topicId: null })}>
              Take out of topic
            </Button>
          )}
        </div>
      </form>
      <ErrorText error={update.error ?? createTopic.error} />
    </section>
  );
}

function LinkSection({ nodes, map }: { nodes: NodeSummary[]; map: MapSnapshot }) {
  const { wid } = useWorkspaceInfo();
  const create = useCreateEdge(wid);
  const remove = useDeleteMany(wid);
  const [type, setType] = useState('RELATED');
  if (nodes.length !== 2) {
    return null;
  }
  const [a, b] = nodes;
  const links = map.edges.filter((e) => e.status !== 'REJECTED'
    && ((e.sourceId === a.id && e.targetId === b.id) || (e.sourceId === b.id && e.targetId === a.id)));
  return (
    <section>
      <SectionTitle>Link</SectionTitle>
      {links.length > 0 ? (
        <ul className="space-y-1" aria-label="Links between them">
          {links.map((e) => (
            <li key={e.id} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs">
              <span className="min-w-0 flex-1 truncate text-fg-muted">
                {e.status === 'SUGGESTED' && <span className="text-warning">suggested: </span>}
                {e.label || label(e.type)}
                <span className="text-fg-subtle"> ({e.sourceId === a.id ? `${a.title} to ${b.title}` : `${b.title} to ${a.title}`})</span>
              </span>
              <Button variant="ghost" size="xs" loading={remove.isPending} aria-label={`Delete link ${e.label || label(e.type)}`}
                onClick={() => remove.mutate({ nodeIds: [], edgeIds: [e.id] })}>
                <TrashIcon size={13} />Delete
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex gap-2">
          <Select aria-label="Link type" value={type} onChange={(e) => setType(e.target.value)}>
            {LINK_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </Select>
          <Button size="sm" loading={create.isPending}
            onClick={() => create.mutate({ sourceId: a.id, targetId: b.id, type })}>
            <LinkIcon size={14} />Link them
          </Button>
        </div>
      )}
      <ErrorText error={create.error ?? remove.error} />
    </section>
  );
}

function TagSection({ nodes }: { nodes: NodeSummary[] }) {
  const { wid } = useWorkspaceInfo();
  const tags = useTags(wid);
  const createTag = useCreateTag(wid);
  const setTags = useSetNodeTags(wid);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const wanted = name.trim();
    setBusy(true);
    setError(null);
    try {
      const tag = tags.data?.find((t) => t.name.toLowerCase() === wanted.toLowerCase())
        ?? await createTag.mutateAsync({ name: wanted });
      await Promise.all(nodes.filter((n) => !n.tagIds.includes(tag.id))
        .map((n) => setTags.mutateAsync({ id: n.id, tagIds: [...n.tagIds, tag.id] })));
      setName('');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <SectionTitle>Tag all</SectionTitle>
      <form className="flex gap-2" onSubmit={add}>
        <Input aria-label="Tag for the selected nodes" list="selection-tags" placeholder="Tag name" maxLength={60}
          value={name} onChange={(e) => setName(e.target.value)} />
        <datalist id="selection-tags">{tags.data?.map((t) => <option key={t.id} value={t.name} />)}</datalist>
        <Button type="submit" size="sm" variant="secondary" disabled={!name.trim()} loading={busy}>
          <TagIcon size={14} />Add
        </Button>
      </form>
      <ErrorText error={error} />
    </section>
  );
}

function ImportanceSection({ ids }: { ids: string[] }) {
  const { wid } = useWorkspaceInfo();
  const update = useUpdateNodes(wid);
  return (
    <section>
      <SectionTitle>Importance</SectionTitle>
      <Select aria-label="Importance for the selected nodes" value="" onChange={(e) => {
        if (e.target.value) update.mutate({ ids, importance: Number(e.target.value) });
      }}>
        <option value="">Set for all...</option>
        {[0, 1, 2, 3, 4, 5].map((i) => <option key={i} value={i}>{i}</option>)}
      </Select>
      <ErrorText error={update.error} />
    </section>
  );
}

const AGENT_TASKS: { type: TaskType; text: string }[] = [
  { type: 'SUMMARISE', text: 'Summarise them' },
  { type: 'SUGGEST_LINKS', text: 'Suggest links between them' },
  { type: 'CLUSTER', text: 'Let the Librarian group them' },
];

function AgentSection({ ids }: { ids: string[] }) {
  const { wid } = useWorkspaceInfo();
  const submit = useSubmitTask(wid);
  return (
    <section>
      <SectionTitle>Ask the agents</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {AGENT_TASKS.map((t) => (
          <Button key={t.type} variant="secondary" size="sm" disabled={submit.isPending}
            onClick={() => submit.mutate({ taskType: t.type, nodeIds: ids }, {
              onSuccess: () => toast.success(`Sent to the agents: ${t.text.toLowerCase()}`,
                { label: 'View feed', onClick: () => useUiStore.getState().setPanelTab('feed') }),
            })}>
            <SparkleIcon size={14} />{t.text}
          </Button>
        ))}
      </div>
      <ErrorText error={submit.error} />
    </section>
  );
}

function DeleteSection({ ids }: { ids: string[] }) {
  const { wid } = useWorkspaceInfo();
  const remove = useDeleteMany(wid);
  return (
    <section className="border-t border-border pt-4">
      <Button variant="ghost" size="sm" className="text-danger-text! hover:bg-danger-soft!" loading={remove.isPending}
        onClick={() => {
          useUiStore.getState().setSelection([]);
          // this panel closes with the selection, so the outcome is told in a toast
          remove.mutate({ nodeIds: ids, edgeIds: [] }, {
            onSuccess: () => toast.success(`Deleted ${ids.length} nodes`, { label: 'Undo', onClick: () => void useUndoStore.getState().undo() }),
            onError: (e) => toast.error('Could not delete the nodes', e),
          });
        }}>
        <TrashIcon size={14} />Delete {ids.length} nodes
      </Button>
      <ErrorText error={remove.error} />
    </section>
  );
}
