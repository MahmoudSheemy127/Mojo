import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { mockUser } from '@/mocks/handlers';
import { useAuthStore } from '@/store/authStore';
import { renderWithProviders } from '@/test/render';
import ResetPasswordPage from '@/pages/ResetPasswordPage';
import LoginPage from '@/pages/LoginPage';

const API = 'http://localhost:4000/api/auth/password-reset';
const generic = 'If that email is registered, a reset link has been sent.';

async function fillPassword(password = 'new-password', confirmation = password) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/^new password$/i), password);
  await user.type(screen.getByLabelText(/^confirm password$/i), confirmation);
  return user;
}

describe('Password reset', () => {
  it.each(['/reset-password', '/reset-password?token=%20'])(
    'blocks missing or blank tokens at %s and offers recovery',
    (route) => {
      renderWithProviders(<ResetPasswordPage />, { route });
      expect(screen.getByRole('alert')).toHaveTextContent(/invalid or has expired/i);
      expect(screen.queryByLabelText(/^new password$/i)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /request a new/i })).toHaveAttribute(
        'href',
        '/login?reset=request',
      );
    },
  );

  it('validates length and confirmation without sending a request, and allows showing passwords', async () => {
    let requests = 0;
    server.use(
      http.post(`${API}/confirm`, () => {
        requests++;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithProviders(<ResetPasswordPage />, { route: '/reset-password?token=test' });
    const user = await fillPassword('short', 'different');
    await user.click(screen.getByRole('button', { name: /^reset password$/i }));
    expect(
      screen.getByText(/at least 8 characters/i, { selector: '[role="alert"]' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/passwords don't match/i)).toBeInTheDocument();
    expect(requests).toBe(0);
    await user.click(screen.getByRole('checkbox', { name: /show passwords/i }));
    expect(screen.getByLabelText(/^new password$/i)).toHaveAttribute('type', 'text');
  });

  it('submits only the token and new password, prevents duplicates, clears session/cache, and returns to login', async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const requests: unknown[] = [];
    server.use(
      http.post(`${API}/confirm`, async ({ request }) => {
        requests.push(await request.json());
        await pending;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    useAuthStore.getState().setUser(mockUser, 'old-token');
    const client = new QueryClient();
    client.setQueryData(['private'], { secret: true });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/reset-password?token=encoded%2Btoken']}>
          <Routes>
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const user = await fillPassword();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(screen.getByRole('button', { name: /reset password/i })).toBeDisabled();
    expect(screen.getByLabelText(/^new password$/i)).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(requests).toEqual([{ token: 'encoded+token', newPassword: 'new-password' }]);
    release();
    expect(await screen.findByText(/your password has been reset/i)).toHaveAttribute(
      'role',
      'status',
    );
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(client.getQueryData(['private'])).toBeUndefined();
  });

  it.each([400, 410])(
    'handles expired or used tokens (%s) with a recovery link',
    async (status) => {
      server.use(
        http.post(`${API}/confirm`, () =>
          HttpResponse.json({ error: { code: 'RESET_TOKEN_INVALID' } }, { status }),
        ),
      );
      renderWithProviders(<ResetPasswordPage />, { route: '/reset-password?token=used' });
      const user = await fillPassword();
      await user.click(screen.getByRole('button', { name: /^reset password$/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/invalid or has expired/i);
      expect(screen.queryByLabelText(/^new password$/i)).not.toBeInTheDocument();
    },
  );

  it.each([422, 429, 500, 'network'] as const)(
    'preserves input and allows retry after %s',
    async (status) => {
      let attempts = 0;
      server.use(
        http.post(`${API}/confirm`, () => {
          attempts++;
          return status === 'network'
            ? HttpResponse.error()
            : HttpResponse.json({ error: { code: 'ERROR' } }, { status });
        }),
      );
      renderWithProviders(<ResetPasswordPage />, { route: '/reset-password?token=valid' });
      const user = await fillPassword();
      await user.click(screen.getByRole('button', { name: /^reset password$/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        status === 429
          ? /too many attempts/i
          : status === 422
            ? /check your details/i
            : /something went wrong/i,
      );
      expect(screen.getByLabelText(/^new password$/i)).toHaveValue('new-password');
      await user.click(screen.getByRole('button', { name: /^reset password$/i }));
      await waitFor(() => expect(attempts).toBe(2));
    },
  );

  it('opens forgot password, validates email, sends the trimmed email, and shows generic confirmation', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/request`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ message: generic }, { status: 202 });
      }),
    );
    renderWithProviders(<LoginPage />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^password$/i), 'old-secret');
    await user.click(screen.getByRole('button', { name: /forgot password/i }));
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/valid email/i);
    expect(body).toBeUndefined();
    await user.type(screen.getByLabelText(/^email$/i), ' unknown@example.com ');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('status')).toHaveTextContent(generic);
    expect(body).toEqual({ email: 'unknown@example.com' });
    await user.click(screen.getByRole('button', { name: /back to log in/i }));
    expect(screen.getByLabelText(/^password$/i)).toHaveValue('');
  });

  it.each([429, 500])('shows request errors (%s) and allows retry', async (status) => {
    server.use(http.post(`${API}/request`, () => new HttpResponse(null, { status })));
    renderWithProviders(<LoginPage />, { route: '/login?reset=request' });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^email$/i), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      status === 429 ? /too many attempts/i : /something went wrong/i,
    );
    expect(screen.getByLabelText(/^email$/i)).toHaveValue('alice@example.com');
    server.use(
      http.post(`${API}/request`, () => HttpResponse.json({ message: generic }, { status: 202 })),
    );
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(generic);
  });
});
