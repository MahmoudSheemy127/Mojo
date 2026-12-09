// src/features/presence/hooks/usePresenceFeed.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, render, screen, act, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePresenceFeed } from './usePresenceFeed';
import { friendsKey } from '@/features/contacts/hooks/useContacts';
import type { PublicUser, SelfUser } from '@/types/api';
import { useAuthStore } from '@/store/authStore';
import { meKey } from '@/features/settings/hooks/useMe';
import { mockUser } from '@/mocks/handlers';
import { HeaderBar } from '@/components/shared/HeaderBar';
import { MemoryRouter } from 'react-router-dom';
import { OverlayContext } from '@/layouts/overlayContext';

// Capture socket handlers so tests can fire them
const socketHandlers = new Map<string, ((...args: unknown[]) => void)[]>();

vi.mock('@/hooks/useSocket', () => ({
  socket: {
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      const list = socketHandlers.get(event) ?? [];
      list.push(handler);
      socketHandlers.set(event, list);
    }),
    off: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      socketHandlers.set(
        event,
        (socketHandlers.get(event) ?? []).filter((h) => h !== handler),
      );
    }),
    emit: vi.fn(),
    connected: false,
  },
}));

const mockFriends: PublicUser[] = [
  {
    id: 'user-1',
    username: 'aria',
    displayName: 'Aria Chen',
    avatarUrl: null,
    bio: null,
    presence: 'online',
  },
  {
    id: 'user-2',
    username: 'ben',
    displayName: 'Ben Okafor',
    avatarUrl: null,
    bio: null,
    presence: 'away',
  },
];

function makeWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

describe('usePresenceFeed', () => {
  let qc: QueryClient;

  beforeEach(() => {
    socketHandlers.clear();
    useAuthStore.getState().clear();
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData([...friendsKey], mockFriends);
  });

  it('updates presence in friends cache when presence:changed fires', () => {
    renderHook(() => usePresenceFeed(), { wrapper: makeWrapper(qc) });

    act(() => {
      const handlers = socketHandlers.get('presence:changed') ?? [];
      handlers.forEach((h) => h({ userId: 'user-1', status: 'dnd' }));
    });

    const friends = qc.getQueryData<PublicUser[]>([...friendsKey]);
    expect(friends?.find((f) => f.id === 'user-1')?.presence).toBe('dnd');
    // Other users are not affected
    expect(friends?.find((f) => f.id === 'user-2')?.presence).toBe('away');
  });

  it('ignores events for unknown user ids', () => {
    renderHook(() => usePresenceFeed(), { wrapper: makeWrapper(qc) });

    act(() => {
      const handlers = socketHandlers.get('presence:changed') ?? [];
      handlers.forEach((h) => h({ userId: 'unknown-user', status: 'offline' }));
    });

    const friends = qc.getQueryData<PublicUser[]>([...friendsKey]);
    expect(friends).toEqual(mockFriends);
  });

  it('does nothing when friends cache is empty', () => {
    qc.removeQueries({ queryKey: [...friendsKey] });

    renderHook(() => usePresenceFeed(), { wrapper: makeWrapper(qc) });

    act(() => {
      const handlers = socketHandlers.get('presence:changed') ?? [];
      handlers.forEach((h) => h({ userId: 'user-1', status: 'offline' }));
    });

    // No error and no data set
    const friends = qc.getQueryData<PublicUser[]>([...friendsKey]);
    expect(friends).toBeUndefined();
  });

  const emitSelf = (status = 'online') => {
    (socketHandlers.get('presence:changed') ?? []).forEach((handler) =>
      handler({ userId: mockUser.id, status }),
    );
  };

  it('changes the signup header from Offline to Online and persists the profile', async () => {
    useAuthStore.getState().setUser({ ...mockUser, presence: 'offline' }, 'tok');
    // Match production: signup data is initially fresh and does not refetch.
    qc.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 } });
    function Shell() {
      usePresenceFeed();
      return <HeaderBar />;
    }
    render(
      <MemoryRouter>
        <OverlayContext.Provider
          value={{ activeModal: null, openModal: vi.fn(), closeModal: vi.fn() }}
        >
          <Shell />
        </OverlayContext.Provider>
      </MemoryRouter>,
      { wrapper: makeWrapper(qc) },
    );
    expect(screen.getByTitle('Offline')).toBeInTheDocument();
    act(() => emitSelf());
    await waitFor(() => expect(screen.getByTitle('Online')).toBeInTheDocument());
    expect(qc.getQueryData<SelfUser>(meKey)).toEqual(mockUser);
    expect(useAuthStore.getState().currentUser).toEqual(mockUser);
  });

  it('seeds a missing profile cache from the authenticated user', async () => {
    useAuthStore.getState().setUser({ ...mockUser, presence: 'offline' }, 'tok');
    renderHook(() => usePresenceFeed(), { wrapper: makeWrapper(qc) });
    act(() => emitSelf('away'));
    await waitFor(() => expect(qc.getQueryData<SelfUser>(meKey)?.presence).toBe('away'));
    expect(useAuthStore.getState().currentUser?.presence).toBe('away');
    expect(qc.getQueryData<SelfUser>(meKey)?.email).toBe(mockUser.email);
  });

  it('cancels a delayed profile response before applying the presence event', async () => {
    const offline = { ...mockUser, presence: 'offline' as const };
    useAuthStore.getState().setUser(offline, 'tok');
    qc.setQueryData(meKey, offline);
    let resolve!: (user: SelfUser) => void;
    let signal: AbortSignal | undefined;
    const request = qc
      .fetchQuery({
        queryKey: meKey,
        queryFn: (context) => {
          signal = context.signal;
          return new Promise<SelfUser>((done) => {
            resolve = done;
          });
        },
      })
      .catch(() => undefined);
    renderHook(() => usePresenceFeed(), { wrapper: makeWrapper(qc) });
    await act(async () => {
      emitSelf();
      await request;
    });
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      resolve(offline);
      await Promise.resolve();
    });
    expect(qc.getQueryData<SelfUser>(meKey)?.presence).toBe('online');
    expect(useAuthStore.getState().currentUser?.presence).toBe('online');
  });

  it.each(['logout', 'switch'])(
    'ignores an own event if the session changes during cancellation: %s',
    async (change) => {
      useAuthStore.getState().setUser({ ...mockUser, presence: 'offline' }, 'tok');
      const offline = useAuthStore.getState().currentUser;
      qc.setQueryData(meKey, offline);
      let finish!: () => void;
      vi.spyOn(qc, 'cancelQueries').mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );
      renderHook(() => usePresenceFeed(), { wrapper: makeWrapper(qc) });
      act(() => emitSelf());
      if (change === 'logout') useAuthStore.getState().clear();
      else
        useAuthStore
          .getState()
          .setUser({ ...mockUser, id: 'another-user', presence: 'dnd' }, 'other-token');
      await act(async () => {
        finish();
        await Promise.resolve();
      });
      expect(qc.getQueryData(meKey)).toEqual(offline);
      expect(useAuthStore.getState().currentUser?.presence).toBe(
        change === 'logout' ? undefined : 'dnd',
      );
    },
  );

  it('does not change own profile for another user’s presence event', () => {
    useAuthStore.getState().setUser(mockUser, 'tok');
    qc.setQueryData(meKey, mockUser);
    renderHook(() => usePresenceFeed(), { wrapper: makeWrapper(qc) });
    act(() => {
      (socketHandlers.get('presence:changed') ?? []).forEach((h) =>
        h({ userId: 'user-1', status: 'offline' }),
      );
    });
    expect(qc.getQueryData(meKey)).toEqual(mockUser);
    expect(useAuthStore.getState().currentUser).toEqual(mockUser);
  });
});
