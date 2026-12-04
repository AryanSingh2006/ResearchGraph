import { http as mock, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '../test/server';
import { tokens } from '../test/fixtures';
import { useAuthStore } from '../store/authStore';
import { ApiError, get } from './client';

describe('api client', () => {
  beforeEach(() => {
    useAuthStore.setState({ accessToken: 'access-1', refreshToken: 'refresh-1', user: tokens().user });
  });

  it('sends the access token', async () => {
    let seen: string | null = null;
    server.use(mock.get('/api/v1/workspaces', ({ request }) => {
      seen = request.headers.get('Authorization');
      return HttpResponse.json([]);
    }));
    await get('/workspaces');
    expect(seen).toBe('Bearer access-1');
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    server.use(
      mock.get('/api/v1/workspaces', ({ request }) =>
        request.headers.get('Authorization') === 'Bearer access-2'
          ? HttpResponse.json([{ id: 'w' }])
          : HttpResponse.json({ status: 401, message: 'expired' }, { status: 401 })),
      mock.post('/api/v1/auth/refresh', () => HttpResponse.json(tokens(2))),
    );
    await expect(get('/workspaces')).resolves.toEqual([{ id: 'w' }]);
    expect(useAuthStore.getState().refreshToken).toBe('refresh-2');
    expect(localStorage.getItem('rg.refreshToken')).toBe('refresh-2');
  });

  it('shares one refresh between parallel calls, because a refresh token works only once', async () => {
    let refreshes = 0;
    server.use(
      mock.get('/api/v1/:thing', ({ request }) =>
        request.headers.get('Authorization') === 'Bearer access-2'
          ? HttpResponse.json('ok')
          : HttpResponse.json({ status: 401, message: 'expired' }, { status: 401 })),
      mock.post('/api/v1/auth/refresh', async () => {
        refreshes += 1;
        return HttpResponse.json(tokens(2));
      }),
    );
    await Promise.all([get('/a'), get('/b'), get('/c')]);
    expect(refreshes).toBe(1);
  });

  it('after a reload gets an access token before the first call instead of collecting 401s', async () => {
    useAuthStore.setState({ accessToken: null });
    const seen: (string | null)[] = [];
    server.use(
      mock.get('/api/v1/:thing', ({ request }) => {
        seen.push(request.headers.get('Authorization'));
        return HttpResponse.json('ok');
      }),
      mock.post('/api/v1/auth/refresh', () => HttpResponse.json(tokens(2))),
    );
    await Promise.all([get('/a'), get('/b')]);
    expect(seen).toEqual(['Bearer access-2', 'Bearer access-2']);
  });

  it('refreshes with the token another tab saved last, not the spent one this tab loaded with', async () => {
    localStorage.setItem('rg.refreshToken', 'refresh-from-other-tab');
    let sent: unknown;
    server.use(
      mock.get('/api/v1/workspaces', ({ request }) =>
        request.headers.get('Authorization') === 'Bearer access-2'
          ? HttpResponse.json([])
          : HttpResponse.json({ status: 401, message: 'expired' }, { status: 401 })),
      mock.post('/api/v1/auth/refresh', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(tokens(2));
      }),
    );
    await expect(get('/workspaces')).resolves.toEqual([]);
    expect(sent).toEqual({ refreshToken: 'refresh-from-other-tab' });
  });

  it('signs out when the refresh fails', async () => {
    server.use(
      mock.get('/api/v1/workspaces', () => HttpResponse.json({ status: 401, message: 'expired' }, { status: 401 })),
      mock.post('/api/v1/auth/refresh', () => HttpResponse.json({ status: 401, message: 'Invalid refresh token' }, { status: 401 })),
    );
    await expect(get('/workspaces')).rejects.toThrow('Invalid refresh token');
    expect(useAuthStore.getState().refreshToken).toBeNull();
  });

  it('turns the backend error body into an ApiError with field details', async () => {
    server.use(mock.get('/api/v1/bad', () => HttpResponse.json(
      { status: 400, error: 'Bad Request', message: 'Validation failed', details: { name: 'must not be blank' } },
      { status: 400 })));
    const error = await get('/bad').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, message: 'Validation failed', details: { name: 'must not be blank' } });
  });

  it('says so when the server cannot be reached', async () => {
    server.use(mock.get('/api/v1/down', () => HttpResponse.error()));
    await expect(get('/down')).rejects.toThrow('The server cannot be reached');
  });

  it('treats a bare 502 from the proxy as an unreachable server', async () => {
    server.use(mock.get('/api/v1/down', () => new HttpResponse(null, { status: 502 })));
    await expect(get('/down')).rejects.toMatchObject({ status: 502, message: expect.stringContaining('cannot be reached') });
  });
});
