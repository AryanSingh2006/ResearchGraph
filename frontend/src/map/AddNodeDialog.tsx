import { type FormEvent, useState } from 'react';
import { useCreateNode } from '../api/map';
import { NODE_TYPES, type NodeType, type Topic } from '../api/types';
import { ApiError } from '../api/client';
import { Button, ErrorText, Field, Input, Modal, Select, TextArea } from '../components/ui';
import { label } from '../lib/format';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useUiStore } from '../store/uiStore';

export default function AddNodeDialog({ topics, onClose }: { topics: Topic[]; onClose: () => void }) {
  const { wid } = useWorkspaceInfo();
  // on a phone the keyboard would cover half the sheet before the person has read it
  const desktop = useMediaQuery('(min-width: 768px)');
  const create = useCreateNode(wid);
  const [form, setForm] = useState({ type: 'PAPER' as NodeType, title: '', url: '', content: '', topicId: '' });
  const details = create.error instanceof ApiError ? create.error.details : {};
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate({
      type: form.type,
      title: form.title.trim(),
      url: form.url.trim() || undefined,
      content: form.content.trim() || undefined,
      topicId: form.topicId || undefined,
    }, {
      onSuccess: (node) => {
        useUiStore.getState().jumpToNode(node.id);
        onClose();
      },
    });
  };

  return (
    <Modal title="Add a node" description="A paper, dataset, piece of code, note, question or result." onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Type">
          <Select value={form.type} onChange={set('type')}>
            {NODE_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </Select>
        </Field>
        <Field label="Title" error={details.title}>
          <Input required maxLength={500} autoFocus={desktop} autoComplete="off" value={form.title} onChange={set('title')} />
        </Field>
        <Field label="Link" error={details.url}>
          <Input type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://…" value={form.url} onChange={set('url')} />
        </Field>
        <Field label="Content or notes" error={details.content}>
          <TextArea rows={3} value={form.content} onChange={set('content')} />
        </Field>
        {topics.length > 0 && (
          <Field label="Topic">
            <Select value={form.topicId} onChange={set('topicId')}>
              <option value="">No topic</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
        )}
        {Object.keys(details).length === 0 && <ErrorText error={create.error} />}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!form.title.trim()} loading={create.isPending}>Add</Button>
        </div>
      </form>
    </Modal>
  );
}
