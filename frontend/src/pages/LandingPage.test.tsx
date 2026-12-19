import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../store/authStore';
import { tokens } from '../test/fixtures';
import { testQueryClient } from '../test/render';
import { server } from '../test/server';
import LandingPage from './LandingPage';

const WORKSPACE = '22222222-2222-2222-2222-222222222222';

function renderLanding() {
  return render(
    <QueryClientProvider client={testQueryClient()}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/register" element={<p>register page</p>} />
          <Route path="/w/:workspaceId" element={<p>the demo workspace</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
  useAuthStore.getState().signOut();
});

describe('landing page', () => {
  it('opens with one h1, both actions and the page navigation', () => {
    renderLanding();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('One map for your research question');
    expect(screen.getAllByRole('button', { name: 'Try the live demo' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Create an account' })[0]).toHaveAttribute('href', '/register');
    expect(within(screen.getByRole('navigation', { name: 'Page' })).getAllByRole('link')).toHaveLength(4);
  });

  it('does not show the old "Runs on a laptop" badge above the heading', () => {
    renderLanding();
    expect(screen.queryByText('Runs on a laptop, no GPU')).not.toBeInTheDocument();
  });

  it('every section has its own heading, one level below the h1', () => {
    renderLanding();
    const names = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(names).toEqual(expect.arrayContaining([
      'Try the whole flow in one click', 'Two things slow research down', 'From the first paper to a shared result',
      'Agents work, you decide', 'Experiments that explain themselves', 'Built to run on your laptop',
      'Every change is an event', 'Start with one question',
    ]));
  });

  it('the demo button creates a demo account, signs in and opens its workspace with the guide', async () => {
    server.use(mock.post('/api/v1/auth/demo', () => HttpResponse.json({ tokens: tokens(), workspaceId: WORKSPACE }, { status: 201 })));
    renderLanding();

    await userEvent.click(screen.getByRole('button', { name: 'Load demo workspace' }));

    expect(await screen.findByText('the demo workspace')).toBeInTheDocument();
    expect(useAuthStore.getState().accessToken).toBe('access-1');
    expect(JSON.parse(localStorage.getItem('rg.demoGuide')!)).toMatchObject({ workspaceId: WORKSPACE, done: [], dismissed: false });
  });

  it('shows the error and stays on the page when the demo cannot start', async () => {
    server.use(mock.post('/api/v1/auth/demo', () => HttpResponse.json({ message: 'Too many attempts. Try again in 60 seconds.' }, { status: 429 })));
    renderLanding();

    await userEvent.click(screen.getAllByRole('button', { name: 'Try the live demo' })[0]!);

    expect(await screen.findByText(/Too many attempts/)).toBeInTheDocument();
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(localStorage.getItem('rg.demoGuide')).toBeNull();
  });

  it('the step switcher shows one step at a time and works from the keyboard', async () => {
    renderLanding();
    const tabs = screen.getByRole('tablist', { name: 'Research steps' });
    expect(within(tabs).getByRole('tab', { name: 'Collect' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Put everything on one canvas')).toBeInTheDocument();

    within(tabs).getByRole('tab', { name: 'Collect' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(within(tabs).getByRole('tab', { name: 'Organise' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Sources sort themselves into topics')).toBeInTheDocument();
    expect(screen.queryByText('Put everything on one canvas')).not.toBeInTheDocument();

    await userEvent.click(within(tabs).getByRole('tab', { name: 'Learn' }));
    expect(screen.getByText('Failures are saved with their fixes')).toBeInTheDocument();
  });

  it('the approval copy moves from waiting to running to done, and can be reset', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderLanding();
    const section = screen.getByRole('region', { name: 'Agents work, you decide' });
    expect(within(section).getByText('Needs approval')).toBeInTheDocument();

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(within(section).getByRole('button', { name: 'Approve' }));
    expect(within(section).getByText('Running')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1200); });
    expect(within(section).getByText('Done')).toBeInTheDocument();
    expect(within(section).getByText('Approved by you')).toBeInTheDocument();

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(within(section).getByRole('button', { name: 'Reset' }));
    expect(within(section).getByText('Needs approval')).toBeInTheDocument();
  });

  it('the reproducibility card lists the reported values of the sample and no invented results', () => {
    renderLanding();
    const table = screen.getByRole('table', { name: /Reported against obtained/ });
    expect(within(table).getByText('0.8281')).toBeInTheDocument();
    expect(within(table).getByText('1.0347')).toBeInTheDocument();
    // the obtained and gap columns stay empty until a real run exists
    expect(within(table).getAllByText('-')).toHaveLength(6);
  });

  it('the run log shows every line when motion is not available', () => {
    renderLanding();
    expect(screen.getByText(/ModuleNotFoundError: No module named 'sklearn'/, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('finished: metrics recorded')).toBeInTheDocument();
  });

  it('the replay slider changes the step text and the number of nodes shown', () => {
    renderLanding();
    const slider = screen.getByRole('slider', { name: 'Replay position' });
    expect(screen.getByText('10 / 10')).toBeInTheDocument();

    slider.focus();
    // arrow keys step a native range input in a real browser; jsdom needs the value set
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(slider, '2');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(screen.getByText('3 / 10')).toBeInTheDocument();
    expect(screen.getByText('Linked the paper: supports the question')).toBeInTheDocument();
  });

  it('draws one map picture per place it is used, each with a text description', () => {
    renderLanding();
    const maps = screen.getAllByRole('img', { name: /A ResearchGraph map/ });
    expect(maps.length).toBeGreaterThanOrEqual(2);
  });

  it('works in both themes: it only uses theme tokens, never a fixed colour class', () => {
    const { container } = renderLanding();
    expect(container.innerHTML).not.toMatch(/(?:bg|text|border)-(?:white|black|slate|gray|zinc)/);
  });

  it('waits for the answer: the demo button is disabled while the account is being made', async () => {
    let release: () => void = () => {};
    server.use(mock.post('/api/v1/auth/demo', async () => {
      await new Promise<void>((r) => { release = r; });
      return HttpResponse.json({ tokens: tokens(), workspaceId: WORKSPACE }, { status: 201 });
    }));
    renderLanding();

    await userEvent.click(screen.getByRole('button', { name: 'Load demo workspace' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Setting up the demo…' })[0]).toBeDisabled());
    release();
    expect(await screen.findByText('the demo workspace')).toBeInTheDocument();
  });
});
