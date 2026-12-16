// src/features/auth/api.ts
import { api, type ApiRequestConfig } from '@/lib/axios';
import type {
  LoginRequest,
  LoginResponse,
  SignupRequest,
  SignupResponse,
  PasswordResetRequest,
  PasswordResetResponse,
  PasswordResetConfirmRequest,
  RefreshResponse,
  SelfUser,
} from '@/types/api';

export async function login(body: LoginRequest): Promise<LoginResponse> {
  const { data } = await api.post<LoginResponse>('/auth/login', body);
  return data;
}

export async function signup(body: SignupRequest): Promise<SignupResponse> {
  const { data } = await api.post<SignupResponse>('/auth/signup', body);
  return data;
}

/** Exchange the httpOnly OAuth cookie, then identify its authenticated user. */
export async function completeOAuth(signal: AbortSignal): Promise<LoginResponse> {
  const { data: { accessToken } } = await api.post<RefreshResponse>(
    '/auth/refresh', undefined, { signal },
  );
  const profileConfig: ApiRequestConfig = {
    signal,
    headers: { Authorization: `Bearer ${accessToken}` },
    // A freshly issued token being rejected must fail this handoff; silently
    // rotating it would leave the returned session holding the rejected token.
    skipAuthRefresh: true,
  };
  const { data: user } = await api.get<SelfUser>('/users/me', profileConfig);
  return { user, accessToken };
}

/** POST /auth/logout — invalidate the refresh token server-side (FR-03). */
export async function logout(): Promise<void> {
  await api.post('/auth/logout');
}

export async function requestPasswordReset(
  body: PasswordResetRequest,
): Promise<PasswordResetResponse> {
  const { data } = await api.post<PasswordResetResponse>('/auth/password-reset/request', body);
  return data;
}

export async function confirmPasswordReset(body: PasswordResetConfirmRequest): Promise<void> {
  await api.post('/auth/password-reset/confirm', body);
}

/** Full-page redirect target that starts the Google OAuth flow (FR-02). */
export function googleOAuthStart(): string {
  return `${import.meta.env.VITE_API_URL}/auth/google`;
}
