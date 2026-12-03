// src/features/presence/hooks/usePresenceFeed.ts
// Listens for presence:changed socket events and updates the friends list cache.
import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocketEvent } from '@/hooks/useSocketEvent';
import { friendsKey } from '@/features/contacts/hooks/useContacts';
import { meKey } from '@/features/settings/hooks/useMe';
import { useAuthStore } from '@/store/authStore';
import type { PublicUser, Presence, SelfUser } from '@/types/api';

/**
 * Subscribes to `presence:changed` socket events and patches the corresponding
 * entry in the friends cache and own profile/auth state. Mount once at the
 * authenticated app level (e.g. AppLayout) so presence stays live while the app
 * is open.
 */
export function usePresenceFeed() {
  const queryClient = useQueryClient();

  const onPresenceChanged = useCallback(
    async (payload: { userId: string; status: Presence }) => {
      queryClient.setQueryData<PublicUser[]>([...friendsKey], (old) => {
        if (!old) return old;
        return old.map((f) => (f.id === payload.userId ? { ...f, presence: payload.status } : f));
      });

      const session = useAuthStore.getState();
      if (session.currentUser?.id !== payload.userId) return;

      // An older GET /users/me must not overwrite this committed transition.
      await queryClient.cancelQueries({ queryKey: meKey });
      const auth = useAuthStore.getState();
      if (auth.currentUser?.id !== payload.userId || auth.accessToken !== session.accessToken)
        return;

      queryClient.setQueryData<SelfUser>(meKey, (old) => ({
        ...(old?.id === payload.userId ? old : auth.currentUser!),
        presence: payload.status,
      }));
      auth.patchUser({ presence: payload.status });
    },
    [queryClient],
  );

  useSocketEvent('presence:changed', onPresenceChanged);
}
