import { replace, type LoaderFunctionArgs } from 'react-router-dom';
import { completeOAuth } from '@/features/auth/api';
import { queryClient } from '@/lib/queryClient';
import { useAuthStore } from '@/store/authStore';

/** Runs once per navigation, outside React's StrictMode effect replay. */
export async function oauthLoader({ request }: LoaderFunctionArgs) {
  useAuthStore.getState().clear();
  queryClient.clear();
  try {
    const { user, accessToken } = await completeOAuth(request.signal);
    if (request.signal.aborted) return null;
    useAuthStore.getState().setUser(user, accessToken);
    return replace('/c');
  } catch {
    if (request.signal.aborted) return null;
    useAuthStore.getState().clear();
    return replace('/login?error=oauth_failed');
  }
}
