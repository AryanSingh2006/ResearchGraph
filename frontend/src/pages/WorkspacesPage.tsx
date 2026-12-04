import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCreateWorkspace, useDeleteWorkspace, useWorkspaces } from '../api/workspaces';
import AppHeader from '../components/AppHeader';
import { ChevronRightIcon, FolderIcon, PlusIcon, TrashIcon } from '../components/icons';
import { Badge, Button, Card, EmptyState, ErrorText, Field, IconButton, Input, Skeleton, TextArea, type Tone } from '../components/ui';
import { useAuthStore } from '../store/authStore';
import { toast } from '../store/toastStore';
import { label, timeAgo } from '../lib/format';

const roleTone: Record<string, Tone> = { OWNER: 'accent', EDITOR: 'info', VIEWER: 'neutral' };

export default function WorkspacesPage() {
  const { data, isLoading, error } = useWorkspaces();
  const create = useCreateWorkspace();
  const remove = useDeleteWorkspace();
  const user = useAuthStore((s) => s.user);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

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
      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_340px] lg:py-10">
        <section className="min-w-0">
          <div className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight">{firstName ? `Hello, ${firstName}` : 'Your workspaces'}</h1>
            <p className="mt-1 text-sm text-fg-subtle">
              {data ? `${data.length} workspace${data.length === 1 ? '' : 's'}. ` : ''}Each one holds a research map, its agents and experiments.
            </p>
          </div>
          <h2 className="sr-only">Your workspaces</h2>
          <div className="space-y-3">
            <ErrorText error={error ?? remove.error} />
          </div>
          {isLoading && (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Card key={i} className="space-y-3 p-4">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-full" />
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
                  className="flex h-full flex-col rounded-xl border border-border bg-surface p-4 shadow-xs transition-all duration-150 hover:-translate-y-px hover:border-border-strong hover:shadow-card">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-sm font-semibold text-accent-text">
                      {w.name.trim().charAt(0).toUpperCase() || 'W'}
                    </span>
                    <div className="min-w-0 flex-1 pr-8">
                      <p className="truncate font-medium text-fg">{w.name}</p>
                      <p className="mt-0.5 line-clamp-2 min-h-[2.5em] text-[13px] text-fg-subtle">
                        {w.description || 'No description'}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-2 text-xs text-fg-subtle">
                    <Badge tone={roleTone[w.myRole] ?? 'neutral'}>{label(w.myRole)}</Badge>
                    <span>Updated {timeAgo(w.updatedAt)}</span>
                    <ChevronRightIcon size={15} className="ml-auto text-fg-faint transition-transform group-hover:translate-x-0.5 group-hover:text-fg-subtle" />
                  </div>
                </Link>
                {w.myRole === 'OWNER' && (
                  <IconButton size="sm" aria-label={`Delete ${w.name}`} title="Delete workspace"
                    className="absolute right-2.5 top-2.5 opacity-100 hover:bg-danger-soft! hover:text-danger-text! md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                    onClick={() => window.confirm(`Delete "${w.name}" and everything in it?`) && remove.mutate(w.id, {
                      onSuccess: () => toast.success(`Deleted "${w.name}"`),
                    })}>
                    <TrashIcon size={15} />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
        </section>

        <aside className="lg:pt-[76px]">
          <Card className="p-5 lg:sticky lg:top-20">
            <h2 className="text-[15px] font-semibold">New workspace</h2>
            <p className="mb-4 mt-0.5 text-[13px] text-fg-subtle">You become its owner and can invite others later.</p>
            <form className="space-y-4" onSubmit={submit}>
              <Field label="Name">
                <Input required maxLength={200} value={name} placeholder="Dropout study" onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Description">
                <TextArea rows={3} maxLength={2000} value={description} placeholder="What is this workspace for?"
                  onChange={(e) => setDescription(e.target.value)} />
              </Field>
              <ErrorText error={create.error} />
              <Button type="submit" className="w-full" loading={create.isPending} disabled={!name.trim()}>
                {!create.isPending && <PlusIcon size={15} />}
                Create
              </Button>
            </form>
          </Card>
        </aside>
      </main>
    </div>
  );
}
