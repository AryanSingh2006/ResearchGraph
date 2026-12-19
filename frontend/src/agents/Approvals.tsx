import { useState } from 'react';
import { useActions, useApprove, useRedirect, useReject } from '../api/agents';
import type { Action, Json } from '../api/types';
import { CheckIcon, CloseIcon, ShieldCheckIcon } from '../components/icons';
import { Avatar, Button, EmptyState, ErrorText, Field, Modal, TextArea } from '../components/ui';
import { withoutAgentPrefix } from './Feed';
import { ErrorState, LoadingRows } from '../components/states';
import { StatusBadge } from './status';
import { formatNumber, label, timeAgo } from '../lib/format';
import { useArrivals } from '../lib/motion';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { toast } from '../store/toastStore';

export default function Approvals() {
  const { wid } = useWorkspaceInfo();
  const actions = useActions(wid);
  const waiting = actions.data?.filter((a) => a.status === 'WAITING_APPROVAL') ?? [];
  const fresh = useArrivals(actions.data && waiting.map((a) => a.id));
  if (actions.isLoading) return <LoadingRows rows={2} label="Loading approvals" />;
  // without the list we cannot say that nothing is waiting
  if (actions.error && !actions.data) {
    return <ErrorState error={actions.error} onRetry={() => void actions.refetch()} retrying={actions.isFetching} />;
  }
  if (waiting.length === 0) {
    return (
      <EmptyState icon={<ShieldCheckIcon size={20} />} title="Nothing waiting for you">
        Agents ask here before anything with side effects, like running a script or installing a package.
      </EmptyState>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {waiting.map((a) => <ApprovalCard key={a.id} action={a} fresh={fresh.has(a.id)} />)}
    </ul>
  );
}

export function ApprovalCard({ action, fresh = false }: { action: Action; fresh?: boolean }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const agentName = action.agentName?.trim() || 'Unknown agent';
  const approve = useApprove(wid);
  const reject = useReject(wid);
  const [redirecting, setRedirecting] = useState(false);
  const busy = approve.isPending || reject.isPending;
  return (
    <li className={`flex gap-3 px-4 py-3 ${fresh ? 'animate-arrive' : ''}`}>
      <Avatar name={agentName} />
      <div className="min-w-0 flex-1">
        <div className="flex h-7 items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />
            <span className="truncate text-label text-fg" title={agentName}>{agentName}</span>
          </span>
          <StatusBadge kind="action" status="WAITING_APPROVAL" />
        </div>
        <p className="text-node-title text-fg">{label(action.taskType)}</p>
        {action.summary && <p className="mt-0.5 text-body-sm text-fg-muted [overflow-wrap:anywhere]">{withoutAgentPrefix(action.summary, agentName)}</p>}
        {action.createdAt && <p className="mt-1 text-caption text-fg-subtle">Asked {timeAgo(action.createdAt)}</p>}
        <div className="mt-3"><PayloadPreview payload={action.payload ?? {}} /></div>
        {action.redirected && <p className="mt-2 text-caption text-warning-text [overflow-wrap:anywhere]">Redirected: {String(action.payload?.instructions ?? '')}</p>}
        {canEdit ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" data-demo="approve" disabled={busy} onClick={() => approve.mutate(action.id, { onSuccess: () => toast.success(`Approved: ${label(action.taskType).toLowerCase()}`) })}><CheckIcon size={14} />Approve</Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setRedirecting(true)}>Redirect</Button>
            <Button size="sm" variant="ghost" className="hover:bg-error-soft! hover:text-error-text!" disabled={busy}
              onClick={() => reject.mutate(action.id, { onSuccess: () => toast.info(`Rejected: ${label(action.taskType).toLowerCase()}`) })}><CloseIcon size={14} />Reject</Button>
          </div>
        ) : (
          <p className="mt-3 text-caption text-fg-subtle">An editor or the owner decides on this.</p>
        )}
        <ErrorText error={approve.error ?? reject.error} />
        {redirecting && <RedirectDialog action={action} onClose={() => setRedirecting(false)} />}
      </div>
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
    <div className="space-y-1.5 rounded-lg bg-surface-2 p-3 text-caption text-fg-muted [overflow-wrap:anywhere]">
      {typeof payload.errorClass === 'string' && (
        <p><span className="font-medium text-fg">Error: </span>{label(payload.errorClass)}
          {typeof payload.error === 'string' && <span className="block truncate font-mono text-mono-sm text-error-text">{payload.error}</span>}</p>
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
          <pre className="mt-1.5 max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-code-bg p-3 font-mono text-mono-sm text-code-fg">{script}</pre>
        </details>
      )}
      <details>
        <summary className="cursor-pointer text-fg-subtle hover:text-fg">Full payload</summary>
        <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-code-bg p-3 font-mono text-mono-sm text-code-fg">{JSON.stringify(payload, null, 2)}</pre>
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
          <TextArea rows={6} className="font-mono text-mono-sm" aria-invalid={!!jsonError || undefined} value={payloadText} onChange={(e) => setPayloadText(e.target.value)} />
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
