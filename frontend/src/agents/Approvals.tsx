import { useState } from 'react';
import { useActions, useApprove, useRedirect, useReject } from '../api/agents';
import type { Action, Json } from '../api/types';
import { CheckIcon, CloseIcon, ShieldCheckIcon } from '../components/icons';
import { Avatar, Button, EmptyState, ErrorText, Field, Modal, TextArea } from '../components/ui';
import { ListSkeleton } from './Feed';
import { formatNumber, label, timeAgo } from '../lib/format';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { toast } from '../store/toastStore';

export default function Approvals() {
  const { wid } = useWorkspaceInfo();
  const actions = useActions(wid);
  const waiting = actions.data?.filter((a) => a.status === 'WAITING_APPROVAL') ?? [];
  if (actions.isLoading) return <ListSkeleton rows={2} />;
  if (waiting.length === 0) {
    return (
      <EmptyState icon={<ShieldCheckIcon size={20} />} title="All clear">
        <p>Nothing waits for approval.</p>
      </EmptyState>
    );
  }
  return (
    <ul className="space-y-3 p-3">
      {waiting.map((a) => <ApprovalCard key={a.id} action={a} />)}
    </ul>
  );
}

export function ApprovalCard({ action }: { action: Action }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const approve = useApprove(wid);
  const reject = useReject(wid);
  const [redirecting, setRedirecting] = useState(false);
  const busy = approve.isPending || reject.isPending;
  return (
    <li className="relative overflow-hidden rounded-xl border border-warning-border bg-surface p-3.5 text-sm shadow-xs">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-warning" />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-warning">Needs approval</p>
          <p className="mt-0.5 font-medium text-fg">{label(action.taskType)}</p>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-fg-subtle">
          <Avatar name={action.agentName} className="h-5 w-5 text-[9px]" />
          {action.agentName} · {timeAgo(action.createdAt)}
        </span>
      </div>
      <p className="mb-2.5 mt-1.5 leading-relaxed text-fg-muted">{action.summary}</p>
      <PayloadPreview payload={action.payload ?? {}} />
      {action.redirected && <p className="mt-2 text-xs text-warning">Redirected: {String(action.payload?.instructions ?? '')}</p>}
      {canEdit ? (
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => approve.mutate(action.id, { onSuccess: () => toast.success(`Approved: ${label(action.taskType).toLowerCase()}`) })}><CheckIcon size={14} />Approve</Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setRedirecting(true)}>Redirect</Button>
          <Button size="sm" variant="ghost" className="hover:bg-danger-soft! hover:text-danger-text!" disabled={busy}
            onClick={() => reject.mutate(action.id, { onSuccess: () => toast.info(`Rejected: ${label(action.taskType).toLowerCase()}`) })}><CloseIcon size={14} />Reject</Button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-fg-subtle">An editor or the owner decides on this.</p>
      )}
      <ErrorText error={approve.error ?? reject.error} />
      {redirecting && <RedirectDialog action={action} onClose={() => setRedirecting(false)} />}
    </li>
  );
}

/** What the action is about to do, so approving it is an informed decision. */
function PayloadPreview({ payload }: { payload: Json }) {
  const params = payload.params as Json | undefined;
  const packages = packageList(payload.packages);
  const script = typeof payload.script === 'string' ? payload.script : null;
  const proposal = payload.proposal as Json | undefined;
  const fix = typeof payload.fix === 'string' ? payload.fix : (proposal?.description as string | undefined);
  return (
    <div className="space-y-1.5 rounded-lg bg-surface-2 p-2.5 text-xs text-fg-muted">
      {typeof payload.errorClass === 'string' && (
        <p><span className="font-medium text-fg">Error: </span>{label(payload.errorClass)}
          {typeof payload.error === 'string' && <span className="block truncate font-mono text-danger-text">{payload.error}</span>}</p>
      )}
      {fix && <p><span className="font-medium text-fg">Fix: </span>{fix}{payload.knownFixId ? ' (from the Fix Library)' : ''}</p>}
      {params && Object.keys(params).length > 0 && (
        <p><span className="font-medium text-fg">Parameters: </span>
          {Object.entries(params).map(([k, v]) => `${k}=${formatNumber(v)}`).join(', ')}</p>
      )}
      {packages.length > 0 && <p><span className="font-medium text-fg">Packages: </span>{packages.join(', ')}</p>}
      {script && (
        <details>
          <summary className="cursor-pointer font-medium text-accent-text hover:underline">Script ({script.split(/\r?\n/).length} lines)</summary>
          <pre className="mt-1.5 max-h-64 overflow-auto rounded-md bg-code-bg p-2.5 font-mono text-[11px] leading-relaxed text-code-fg">{script}</pre>
        </details>
      )}
      <details>
        <summary className="cursor-pointer text-fg-subtle hover:text-fg">Full payload</summary>
        <pre className="mt-1.5 max-h-48 overflow-auto rounded-md border border-border bg-surface p-2.5 font-mono text-[11px] leading-relaxed">{JSON.stringify(payload, null, 2)}</pre>
      </details>
    </div>
  );
}

/** Packages come as a list of names or as a name to version map. */
export function packageList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (value && typeof value === 'object') return Object.entries(value).map(([k, v]) => (v ? `${k} ${v}` : k));
  return [];
}

export function RedirectDialog({ action, onClose }: { action: Action; onClose: () => void }) {
  const { wid } = useWorkspaceInfo();
  const redirect = useRedirect(wid);
  const [instructions, setInstructions] = useState('');
  const [payloadText, setPayloadText] = useState(() =>
    action.payload?.params ? JSON.stringify({ params: action.payload.params }, null, 2) : '{}');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const submit = () => {
    let payload: Json | undefined;
    try {
      const parsed = JSON.parse(payloadText || '{}');
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
      payload = Object.keys(parsed).length ? parsed : undefined;
    } catch {
      setJsonError('The payload must be a JSON object, for example {"params": {"dropout": 0.2}}');
      return;
    }
    setJsonError(null);
    redirect.mutate({ id: action.id, instructions: instructions.trim(), payload }, {
      onSuccess: () => {
        toast.success('Sent back with your instructions');
        onClose();
      },
    });
  };

  return (
    <Modal title={`Redirect: ${label(action.taskType)}`} description="Change the plan before it runs. It stays in the queue until you approve it."
      onClose={onClose} wide>
      <div className="space-y-4">
        <Field label="Instructions">
          <TextArea rows={2} maxLength={2000} value={instructions} onChange={(e) => setInstructions(e.target.value)}
            placeholder="For example: use less dropout" />
        </Field>
        <Field label="Payload changes (JSON)" error={jsonError ?? undefined}>
          <TextArea rows={6} className="font-mono text-xs" aria-invalid={!!jsonError || undefined} value={payloadText} onChange={(e) => setPayloadText(e.target.value)} />
        </Field>
        <ErrorText error={redirect.error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!instructions.trim()} loading={redirect.isPending} onClick={submit}>Redirect</Button>
        </div>
      </div>
    </Modal>
  );
}
