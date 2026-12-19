import { useCallback, useRef, useState } from 'react';
import { useLoadSample } from '../api/experiments';
import { useCreateTopic } from '../api/map';
import type { Workspace } from '../api/types';
import { useUpdateSettings } from '../api/workspaces';
import { DownloadIcon, FlaskIcon, MoreIcon, SendIcon, SettingsIcon, ShareIcon, TopicIcon } from '../components/icons';
import { Button, ErrorText, Field, IconButton, Input, MenuDivider, MenuItem, MenuLabel, MenuPanel, Modal, useDismiss } from '../components/ui';
import { DEFAULT_TOPIC_COLOUR, TOPIC_PALETTE } from '../lib/format';
import { toast } from '../store/toastStore';
import { useUiStore } from '../store/uiStore';
import ExportDialog from './ExportDialog';
import ShareDialog from './ShareDialog';
import TelegramDialog from './TelegramDialog';

export default function WorkspaceMenu({ workspace }: { workspace: Workspace }) {
  const [open, setOpen] = useState<'menu' | 'settings' | 'topic' | 'export' | 'share' | 'telegram' | null>(null);
  const sample = useLoadSample(workspace.id);
  const canEdit = workspace.myRole !== 'VIEWER';
  const isOwner = workspace.myRole === 'OWNER';
  const ref = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setOpen((o) => (o === 'menu' ? null : o)), []);
  useDismiss(ref, open === 'menu', closeMenu);

  return (
    <div ref={ref} className="relative">
      <IconButton variant="secondary" size="sm" data-demo="more" aria-label="More" title="More actions" aria-haspopup="menu" aria-expanded={open === 'menu'}
        onClick={() => setOpen(open === 'menu' ? null : 'menu')}>
        <MoreIcon size={16} />
      </IconButton>
      {open === 'menu' && (
        <MenuPanel>
          {canEdit && <MenuLabel>Map</MenuLabel>}
          {canEdit && (
            <MenuItem icon={<FlaskIcon size={16} />} onClick={() => {
              setOpen(null);
              sample.mutate(undefined, {
                onSuccess: (r) => {
                  toast.success('Dropout sample loaded');
                  useUiStore.getState().openExperiment(r.experiment.id);
                },
                onError: (e) => toast.error('Could not load the Dropout sample', e),
              });
            }}>Load Dropout sample</MenuItem>
          )}
          {canEdit && <MenuItem icon={<TopicIcon size={16} />} onClick={() => setOpen('topic')}>New topic</MenuItem>}
          {canEdit && <MenuDivider />}
          <MenuLabel>Share and export</MenuLabel>
          {isOwner && <MenuItem demo="share-item" icon={<ShareIcon size={16} />} onClick={() => setOpen('share')}>Share…</MenuItem>}
          <MenuItem icon={<DownloadIcon size={16} />} onClick={() => setOpen('export')}>Export…</MenuItem>
          <MenuItem icon={<SendIcon size={16} />} onClick={() => setOpen('telegram')}>Telegram…</MenuItem>
          {isOwner && (
            <>
              <MenuDivider />
              <MenuItem icon={<SettingsIcon size={16} />} onClick={() => setOpen('settings')}>Workspace settings</MenuItem>
            </>
          )}
          {!canEdit && (
            <>
              <MenuDivider />
              <p className="max-w-60 px-2.5 py-1.5 text-caption text-fg-subtle">You can view this workspace but not change it.</p>
            </>
          )}
        </MenuPanel>
      )}
      {open === 'settings' && <SettingsDialog workspace={workspace} onClose={() => setOpen(null)} />}
      {open === 'topic' && <TopicDialog wid={workspace.id} onClose={() => setOpen(null)} />}
      {open === 'export' && <ExportDialog wid={workspace.id} name={workspace.name} onClose={() => setOpen(null)} />}
      {open === 'share' && <ShareDialog workspace={workspace} onClose={() => setOpen(null)} />}
      {open === 'telegram' && <TelegramDialog onClose={() => setOpen(null)} />}
    </div>
  );
}

function SettingsDialog({ workspace, onClose }: { workspace: Workspace; onClose: () => void }) {
  const update = useUpdateSettings(workspace.id);
  const autoApply = workspace.settings?.autoApplyKnownFixes === true;
  return (
    <Modal title="Workspace settings" description={workspace.name} onClose={onClose}
      footer={<Button variant="secondary" onClick={onClose}>Done</Button>}>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3.5 transition-colors hover:bg-surface-2">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--rg-accent)]" checked={autoApply} disabled={update.isPending}
          onChange={(e) => update.mutate({ ...workspace.settings, autoApplyKnownFixes: e.target.checked })} />
        <span className="text-body">
          <span className="font-medium text-fg">Apply known fixes without asking</span>
          <span className="mt-0.5 block text-body-sm text-fg-subtle">
            When a run fails with an error the Fix Library has already fixed, the Debugger applies that fix and retries
            without waiting for approval. New fixes still wait.
          </span>
        </span>
      </label>
      <div className="mt-3"><ErrorText error={update.error} /></div>
    </Modal>
  );
}

function TopicDialog({ wid, onClose }: { wid: string; onClose: () => void }) {
  const create = useCreateTopic(wid);
  const [name, setName] = useState('');
  const [color, setColor] = useState(DEFAULT_TOPIC_COLOUR);
  return (
    <Modal title="New topic" description="Group related nodes on the map." onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        create.mutate({ name: name.trim(), color }, {
          onSuccess: (topic) => {
            toast.success(`Topic "${topic.name}" created`);
            onClose();
          },
        });
      }}>
        <Field label="Name"><Input required maxLength={200} value={name} autoFocus={window.matchMedia?.('(min-width: 768px)').matches} onChange={(e) => setName(e.target.value)} /></Field>
        <div role="group" aria-labelledby="topic-colour">
          <span id="topic-colour" className="mb-1.5 block text-label text-fg">Colour</span>
          <div className="flex flex-wrap items-center gap-2">
            {TOPIC_PALETTE.map((c) => (
              <button key={c.value} type="button" aria-label={c.name} title={c.name} aria-pressed={color === c.value}
                onClick={() => setColor(c.value)}
                className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-elevated transition-transform hover:scale-110 focus-visible:outline-offset-4 ${color === c.value ? 'ring-2 ring-fg' : ''}`}
                style={{ background: c.token }} />
            ))}
          </div>
        </div>
        <ErrorText error={create.error} />
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!name.trim()} loading={create.isPending}>Create</Button>
        </div>
      </form>
    </Modal>
  );
}
