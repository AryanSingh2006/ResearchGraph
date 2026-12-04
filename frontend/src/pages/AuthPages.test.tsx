import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useAuthStore } from '../store/authStore';
import { tokens } from '../test/fixtures';
import { testQueryClient } from '../test/render';
import { server } from '../test/server';
import LoginPage from './LoginPage';
import RegisterPage from './RegisterPage';

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={testQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/" element={<p>workspace list</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('auth pages', () => {
  it('shows the sign-in form next to a picture of a real map', () => {
    renderAt('/login');
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in to ResearchGraph' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /one research map/ })).toBeInTheDocument();
    // one picture per theme, the stylesheet shows the right one
    expect(screen.getAllByRole('img', { name: /A ResearchGraph map/ })).toHaveLength(2);
  });

  it('login stores the tokens and opens the workspace list', async () => {
    let body: unknown;
    server.use(mock.post('/api/v1/auth/login', async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(tokens());
    }));
    renderAt('/login');
    await userEvent.type(screen.getByLabelText('Email'), ' ada@example.com ');
    await userEvent.type(screen.getByLabelText('Password'), 'secret-password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('workspace list')).toBeInTheDocument();
    expect(body).toEqual({ email: 'ada@example.com', password: 'secret-password' });
    expect(useAuthStore.getState().accessToken).toBe('access-1');
  });

  it('login shows the server message on bad credentials', async () => {
    server.use(mock.post('/api/v1/auth/login', () =>
      HttpResponse.json({ status: 401, message: 'Wrong email or password' }, { status: 401 })));
    renderAt('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'nope-nope');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password');
  });

  it('register shows a taken display name', async () => {
    server.use(mock.post('/api/v1/auth/register', () =>
      HttpResponse.json({ status: 409, message: 'This display name is already taken', details: {} }, { status: 409 })));
    renderAt('/register');
    await userEvent.type(screen.getByLabelText('Display name'), 'Ada');
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText(/Password/), 'long-enough-1');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This display name is already taken');
  });

  it('register shows field errors next to the field', async () => {
    server.use(mock.post('/api/v1/auth/register', () => HttpResponse.json(
      { status: 400, message: 'Validation failed', details: { email: 'must be a well-formed email address' } },
      { status: 400 })));
    renderAt('/register');
    await userEvent.type(screen.getByLabelText('Display name'), 'Ada');
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText(/Password/), 'long-enough-1');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('must be a well-formed email address')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
