// src/features/settings/hooks/useMe.ts
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/authStore';
import type { SelfUser } from '@/types/api';
import { getMe } from '../api';

/** Query key for the current user's profile (@fe-design §2.6). */
export const meKey = ['me'] as const;

/**
 * Current-user profile query. Seeds from the persisted auth store so the UI is
 * populated instantly after login/refresh, then revalidates from GET /users/me.
 */
export function useMe() {
  const currentUser = useAuthStore((s) => s.currentUser);
  const query = useQuery<SelfUser>({
    queryKey: meKey,
    queryFn: ({ signal }) => getMe(signal),
    ...(currentUser ? { initialData: currentUser } : {}),
  });

  useEffect(() => {
    const user = query.data;
    const auth = useAuthStore.getState();
    if (user && auth.currentUser?.id === user.id && auth.currentUser.presence !== user.presence) {
      auth.patchUser({ presence: user.presence });
    }
  }, [query.data]);

  return query;
}
