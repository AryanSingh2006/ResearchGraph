import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCreateWorkspace, useDeleteWorkspace, useWorkspaces } from '../api/workspaces';
import AppHeader from '../components/AppHeader';
import { ChevronRightIcon, FolderIcon, PlusIcon, TrashIcon } from '../components/icons';
import { Badge, Button, Card, EmptyState, ErrorText, Field, IconButton, Input, Modal, Skeleton, TextArea, type Tone } from '../components/ui';
import { useAuthStore } from '../store/authStore';
import { toast } from '../store/toastStore';
import { label, timeAgo } from '../lib/format';

const roleTone: Record<string, Tone> = { OWNER: 'accent', EDITOR: 'neutral', VIEWER: 'neutral' };

export default function WorkspacesPage() {
  const { data, isLoading, error } = useWorkspaces();
  const create = useCreateWorkspace();
  const remove = useDeleteWorkspace();
  const user = useAuthStore((s) => s.user);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate({ name: name.trim(), description: description.trim() || undefined }, {
      onSuccess: () => {
        setName('');
        setDescription('');
      },
    });
  };

  const firstName = user?.displayName?.split(/\s+/)[0];

  return (
    <div className="min-h-full">
      <AppHeader />
      <main id="main" tabIndex={-1} className="outline-none mx-auto max-w-[1120px] px-4 pb-12 pt-8 sm:px-6">
        <header className="mb-6">
          <h1 className="text-title text-balance text-fg">{firstName ? `Hello, ${firstName}` : 'Your workspaces'}</h1>
          <p className="mt-1 text-body-sm text-fg-subtle">
            {data ? `${data.length} workspace${data.length === 1 ? '' : 's'}. ` : ''}Each one holds a research map, its agents and experiments.
          </p>
        </header>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
          <section className="min-w-0 space-y-3" aria-labelledby="workspaces-heading">
            <h2 id="workspaces-heading" className="sr-only">Your workspaces</h2>
            <ErrorText error={error ?? remove.error} />
            {isLoading && (
              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1, 2, 3].map((i) => (
                  <Card key={i} className="space-y-3 p-4">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </Card>
                ))}
              </div>
            )}
            {data?.length === 0 && (
              <Card className="border-dashed">
                <EmptyState icon={<FolderIcon size={20} />} title="No workspaces yet">
                  Create your first one with the form. A workspace keeps papers, notes, links and experiments together.
                </EmptyState>
              </Card>
            )}
            <ul className="grid gap-3 sm:grid-cols-2">
              {data?.map((w) => (
                <li key={w.id} className="group relative">
                  <Link to={`/w/${w.id}`}
                    className="flex h-full items-start gap-3 rounded-xl border border-border bg-surface p-4 transition-[background-color,border-color] duration-150 hover:border-border-strong hover:bg-surface-2">
                    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-label text-fg-muted">
                      {w.name.trim().charAt(0).toUpperCase() || 'W'}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col self-stretch">
                      <p className="truncate pr-8 text-node-title leading-8 text-fg">{w.name}</p>
                      {w.description && <p className="line-clamp-2 pr-2 text-body-sm text-fg-subtle">{w.description}</p>}
                      <div className="mt-auto flex items-center gap-2 pt-3 text-caption text-fg-subtle">
                        <Badge tone={roleTone[w.myRole] ?? 'neutral'}>{label(w.myRole)}</Badge>
                        <span>Updated {timeAgo(w.updatedAt)}</span>
                        <ChevronRightIcon size={14} className="ml-auto transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </div>
                  </Link>
                  {w.myRole === 'OWNER' && (
                    <IconButton size="sm" aria-label={`Delete ${w.name}`} title="Delete workspace"
                      className="absolute right-2 top-2 opacity-100 hover:bg-error-soft! hover:text-error-text! md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                      onClick={() => setDeleting({ id: w.id, name: w.name })}>
                      <TrashIcon size={16} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <aside className="lg:sticky lg:top-20">
            <Card className="p-5">
              <h2 className="text-title-sm text-fg">New workspace</h2>
              <p className="mt-1 text-body-sm text-fg-subtle">You become its owner and can invite others later.</p>
              <form className="mt-5 space-y-4" onSubmit={submit}>
                <Field label="Name">
                  <Input required maxLength={200} value={name} placeholder="e.g. Attention replication" onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field label="Description">
                  <TextArea rows={3} maxLength={2000} value={description} placeholder="What is this workspace for?"
                    onChange={(e) => setDescription(e.target.value)} />
                </Field>
                <ErrorText error={create.error} />
                <Button type="submit" className="w-full" loading={create.isPending} disabled={!name.trim()}>
                  {!create.isPending && <PlusIcon size={16} />}
                  Create workspace
                </Button>
              </form>
            </Card>
          </aside>
        </div>
      </main>
      {deleting && (
        <Modal title="Delete workspace?" onClose={() => !remove.isPending && setDeleting(null)}
          footer={(
            <>
              <Button variant="ghost" disabled={remove.isPending} onClick={() => setDeleting(null)}>Keep it</Button>
              <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(deleting.id, {
                onSuccess: () => {
                  toast.success(`Deleted "${deleting.name}"`);
                  setDeleting(null);
                },
              })}>Delete workspace</Button>
            </>
          )}>
          <p className="text-body text-fg-muted">
            <span className="font-medium text-fg">{deleting.name}</span> and everything in it (nodes, notes, agent history and
            experiment runs) will be deleted for everyone who has access. This cannot be undone.
          </p>
          <div className="mt-3"><ErrorText error={remove.error} /></div>
        </Modal>
      )}
    </div>
  );
}
