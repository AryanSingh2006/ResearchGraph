import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { WorkspaceRole } from '../api/types';
import type { LiveStatus } from '../live/useLive';
import { Toaster } from '../components/Toast';
import { WorkspaceContext } from '../lib/workspaceContext';
import { WID } from './fixtures';

export function testQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

export function renderApp(ui: ReactElement, opts: { role?: WorkspaceRole; route?: string; client?: QueryClient; live?: LiveStatus } = {}) {
  const client = opts.client ?? testQueryClient();
  const role = opts.role ?? 'OWNER';
  const result = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[opts.route ?? '/']}>
        <WorkspaceContext.Provider value={{ wid: WID, role, canEdit: role !== 'VIEWER', live: opts.live }}>{ui}<Toaster /></WorkspaceContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...result, client };
}
