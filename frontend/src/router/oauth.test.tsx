import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { router } from './index';
import { server } from '@/mocks/server';
import { mockUser } from '@/mocks/handlers';
import { useAuthStore } from '@/store/authStore';
import { queryClient } from '@/lib/queryClient';

const API = 'http://localhost:4000/api';
vi.mock('@/pages/HomePage', () => ({ default: () => <div>Home</div> }));
vi.mock('@/pages/LoginPage', () => ({ default: () => <div>Login</div> }));
vi.mock('@/pages/SettingsPage', () => ({ default: () => null }));
vi.mock('@/pages/ResetPasswordPage', () => ({ default: () => null }));
vi.mock('@/layouts/AppLayout', async () => {
  const { Outlet } = await import('react-router-dom');
  return { default: Outlet };
});
let testRouter: ReturnType<typeof createMemoryRouter>;

afterEach(() => {
  testRouter?.dispose();
  queryClient.clear();
});

function startOAuth() {
  // Keep the production routes and loaders, replacing destination UI only.
  testRouter = createMemoryRouter(router.routes, { initialEntries: ['/oauth'] });
  render(
    <StrictMode>
      <RouterProvider router={testRouter} />
    </StrictMode>,
  );
}

describe('OAuth callback route', () => {
  it('exchanges the cookie once, loads the Google user, and authenticates before going home', async () => {
    let refreshes = 0;
    let profileAuthorization: string | null = null;
    let credentials: RequestCredentials | undefined;
    useAuthStore.getState().setUser({ ...mockUser, id: 'previous-user' }, 'old-token');
    queryClient.setQueryData(['previous-user-data'], 'private');
    server.use(
      http.post(`${API}/auth/refresh`, ({ request }) => {
        refreshes++;
        credentials = request.credentials;
        return HttpResponse.json({ accessToken: 'google-token' });
      }),
      http.get(`${API}/users/me`, ({ request }) => {
        profileAuthorization = request.headers.get('Authorization');
        expect(useAuthStore.getState().isAuthenticated).toBe(false);
        return HttpResponse.json(mockUser);
      }),
    );
    startOAuth();
    await waitFor(() => expect(testRouter.state.location.pathname).toBe('/c'));
    expect(refreshes).toBe(1);
    expect(credentials).toBe('include');
    expect(profileAuthorization).toBe('Bearer google-token');
    expect(useAuthStore.getState()).toMatchObject({
      currentUser: mockUser,
      accessToken: 'google-token',
      isAuthenticated: true,
    });
    expect(queryClient.getQueryData(['previous-user-data'])).toBeUndefined();
  });

  it.each(['refresh', 'profile', 'profile unauthorized'])(
    'returns to login with cleared auth when %s fails',
    async (failure) => {
      let refreshes = 0;
      server.use(
        http.post(`${API}/auth/refresh`, () => {
          refreshes++;
          // Bound the test even if a regression recursively refreshes on 401.
          return failure === 'refresh'
            ? new HttpResponse(null, { status: refreshes === 1 ? 401 : 500 })
            : HttpResponse.json({ accessToken: 'google-token' });
        }),
        http.get(`${API}/users/me`, () => new HttpResponse(null, {
          status: failure === 'profile unauthorized' ? 401 : 500,
        })),
      );
      useAuthStore.getState().setUser(mockUser, 'stale-token');
      startOAuth();
      await waitFor(() => expect(testRouter.state.location.pathname).toBe('/login'));
      expect(testRouter.state.location.search).toBe('?error=oauth_failed');
      expect(refreshes).toBe(1);
      expect(useAuthStore.getState()).toMatchObject({
        currentUser: null,
        accessToken: null,
        isAuthenticated: false,
      });
    },
  );
});
