import { type FormEvent, useState } from 'react';
import { ApiError } from '../api/client';
import { useCreateExperiment, useTemplates } from '../api/experiments';
import { useMap } from '../api/map';
import { Button, ErrorText, Field, Input, Modal, Select, TextArea } from '../components/ui';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useUiStore } from '../store/uiStore';

/** "accuracy=0.83, loss=1.0" -> { accuracy: 0.83, loss: 1.0 }; returns an error text for anything else. */
export function parseMetrics(text: string): Record<string, number> | string {
  const result: Record<string, number> = {};
  for (const part of text.split(/[,\n]/).map((p) => p.trim()).filter(Boolean)) {
    const [name, value] = part.split('=').map((p) => p?.trim());
    const number = Number(value);
    if (!name || value === undefined || value === '' || Number.isNaN(number)) {
      return `"${part}" should look like name=number`;
    }
    result[name] = number;
  }
  return result;
}

export default function CreateExperimentDialog({ onClose }: { onClose: () => void }) {
  const { wid } = useWorkspaceInfo();
  const templates = useTemplates();
  const map = useMap(wid);
  const create = useCreateExperiment(wid);
  const [form, setForm] = useState({ title: '', question: '', template: '', sourceNodeId: '', metrics: '' });
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const details = create.error instanceof ApiError ? create.error.details : {};
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const metrics = parseMetrics(form.metrics);
    if (typeof metrics === 'string') {
      setMetricsError(metrics);
      return;
    }
    setMetricsError(null);
    create.mutate({
      title: form.title.trim(),
      question: form.question.trim() || undefined,
      template: form.template || undefined,
      sourceNodeId: form.sourceNodeId || undefined,
      reportedMetrics: Object.keys(metrics).length ? metrics : undefined,
    }, {
      onSuccess: (x) => {
        onClose();
        useUiStore.getState().openExperiment(x.id);
      },
    });
  };

  return (
    <Modal title="New experiment" description="The Planner writes the plan; the first run waits for your approval." onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Title" error={details.title}>
          <Input required maxLength={300} value={form.title} onChange={set('title')} />
        </Field>
        <Field label="Question" error={details.question}>
          <TextArea rows={2} maxLength={4000} placeholder="Does dropout reduce overfitting on two-moons?"
            value={form.question} onChange={set('question')} />
        </Field>
        <Field label="Script template">
          <Select value={form.template} onChange={set('template')}>
            <option value="">Let the Planner pick</option>
            {templates.data?.map((t) => <option key={t.name} value={t.name}>{t.title}</option>)}
          </Select>
        </Field>
        <Field label="Source node (paper or question)">
          <Select value={form.sourceNodeId} onChange={set('sourceNodeId')}>
            <option value="">None</option>
            {map.data?.nodes.map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}
          </Select>
        </Field>
        <Field label="Reported metrics, to compare with (optional)" error={metricsError ?? details.reportedMetrics}>
          <Input placeholder="test_accuracy=0.83, generalization_gap=0.15" value={form.metrics} onChange={set('metrics')} />
        </Field>
        {Object.keys(details).length === 0 && <ErrorText error={create.error} />}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!form.title.trim()} loading={create.isPending}>Create</Button>
        </div>
      </form>
    </Modal>
  );
}
