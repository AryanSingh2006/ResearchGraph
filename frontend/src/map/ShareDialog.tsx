import { useState } from 'react';
import {
  shareUrl, useChangeRole, useCreateShareLink, useInviteMember, useMembers, useRemoveMember, useRevokeShareLink,
  useShareLinks,
} from '../api/share';
import type { ShareLink, Workspace, WorkspaceRole } from '../api/types';
import { CheckIcon, CopyIcon, TrashIcon } from '../components/icons';
import { Avatar, Badge, Button, ErrorText, IconButton, Input, Modal, SectionTitle, Select, Skeleton } from '../components/ui';
import { useAuthStore } from '../store/authStore';
import { toast } from '../store/toastStore';

const EXPIRY = [
  { value: '', label: 'Never expires' },
  { value: '7', label: 'Expires in 7 days' },
  { value: '30', label: 'Expires in 30 days' },
];

export default function ShareDialog({ workspace, onClose }: { workspace: Workspace; onClose: () => void }) {
  return (
    <Modal title="Share workspace" description={workspace.name} onClose={onClose}
      footer={<Button variant="secondary" onClick={onClose}>Done</Button>}>
      <div className="space-y-6">
        <Members wid={workspace.id} />
        <PublicLinks wid={workspace.id} />
      </div>
    </Modal>
  );
}

function Members({ wid }: { wid: string }) {
  const members = useMembers(wid);
  const invite = useInviteMember(wid);
  const changeRole = useChangeRole(wid);
  const remove = useRemoveMember(wid);
  const me = useAuthStore((s) => s.user?.id);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRole>('EDITOR');

  return (
    <section>
      <SectionTitle>People</SectionTitle>
      <form className="mt-2 flex gap-2" onSubmit={(e) => {
        e.preventDefault();
        invite.mutate({ email: email.trim(), role }, { onSuccess: () => setEmail('') });
      }}>
        <Input type="email" required placeholder="Email of a registered user" aria-label="Email" value={email}
          onChange={(e) => { setEmail(e.target.value); invite.reset(); }} />
        <Select aria-label="Role for the new member" className="w-28 shrink-0" value={role}
          onChange={(e) => setRole(e.target.value as WorkspaceRole)}>
          <option value="EDITOR">Editor</option>
          <option value="VIEWER">Viewer</option>
        </Select>
        <Button type="submit" className="shrink-0" disabled={!email.trim()} loading={invite.isPending}>Add</Button>
      </form>
      <div className="mt-2 space-y-2">
        <ErrorText error={invite.error ?? changeRole.error ?? remove.error ?? members.error} />
      </div>
      {members.isPending ? <Skeleton className="mt-3 h-24" /> : (
        <ul className="mt-2 divide-y divide-border">
          {members.data?.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 py-2.5">
              <Avatar name={m.displayName} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-label text-fg">{m.displayName}{m.userId === me && <span className="font-normal text-fg-subtle"> (you)</span>}</p>
                <p className="truncate text-caption text-fg-subtle">{m.email}</p>
              </div>
              {m.role === 'OWNER' ? <Badge tone="accent">Owner</Badge> : (
                <>
                  <Select aria-label={`Role of ${m.displayName}`} className="w-28" value={m.role}
                    disabled={changeRole.isPending}
                    onChange={(e) => changeRole.mutate({ userId: m.userId, role: e.target.value as WorkspaceRole })}>
                    <option value="EDITOR">Editor</option>
                    <option value="VIEWER">Viewer</option>
                  </Select>
                  <IconButton size="sm" aria-label={`Remove ${m.displayName}`} title="Remove from workspace"
                    onClick={() => remove.mutate(m.userId)}>
                    <TrashIcon size={16} />
                  </IconButton>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PublicLinks({ wid }: { wid: string }) {
  const links = useShareLinks(wid);
  const create = useCreateShareLink(wid);
  const revoke = useRevokeShareLink(wid);
  const [expiry, setExpiry] = useState('');
  const active = links.data?.filter((l) => !l.revoked && !expired(l)) ?? [];

  return (
    <section>
      <SectionTitle>Read-only links</SectionTitle>
      <p className="mt-1 text-body-sm text-fg-subtle">
        Anyone with the link can see the map and its links without signing in. They cannot see notes or change anything.
      </p>
      <div className="mt-2 flex gap-2">
        <Select aria-label="Link expiry" value={expiry} onChange={(e) => setExpiry(e.target.value)}>
          {EXPIRY.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
        </Select>
        <Button className="shrink-0" data-demo="create-link" loading={create.isPending}
          onClick={() => create.mutate(expiry ? Number(expiry) : null)}>Create link</Button>
      </div>
      <div className="mt-2"><ErrorText error={create.error ?? revoke.error ?? links.error} /></div>
      {links.isPending ? <Skeleton className="mt-3 h-12" /> : active.length === 0 ? (
        <p className="mt-3 text-body-sm text-fg-subtle">No active links.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {active.map((l) => <LinkRow key={l.id} link={l} onRevoke={() => revoke.mutate(l.id)} />)}
        </ul>
      )}
    </section>
  );
}

function LinkRow({ link, onRevoke }: { link: ShareLink; onRevoke: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = shareUrl(link.token);
  return (
    <li className="rounded-lg border border-border p-2.5">
      <div className="flex items-center gap-2">
        <Input readOnly aria-label="Share link" value={url} className="font-mono text-mono-sm!"
          onFocus={(e) => e.target.select()} />
        <IconButton size="sm" aria-label="Copy link" title="Copy link" onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
            toast.success('Link copied');
          } catch {
            toast.error('Could not copy the link. Select it and copy it by hand.');
          }
        }}>
          {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
        </IconButton>
        <IconButton size="sm" aria-label="Revoke link" title="Revoke link" onClick={onRevoke}>
          <TrashIcon size={16} />
        </IconButton>
      </div>
      <p className="mt-1.5 text-caption text-fg-subtle">
        {link.expiresAt ? `Expires ${new Date(link.expiresAt).toLocaleDateString()}` : 'Never expires'}
        <span className="mx-1.5 text-fg-faint">/</span>
        Created {new Date(link.createdAt).toLocaleDateString()}
      </p>
    </li>
  );
}

function expired(link: ShareLink) {
  return !!link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now();
}
