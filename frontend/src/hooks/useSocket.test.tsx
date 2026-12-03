import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useSocket } from './useSocket';
import { useMe, meKey } from '@/features/settings/hooks/useMe';
import { getMe } from '@/features/settings/api';
import { useAuthStore } from '@/store/authStore';
import { mockUser } from '@/mocks/handlers';

const { handlers, fakeSocket } = vi.hoisted(() => {
  const handlers = new Map<string, () => void>();
  const fakeSocket = {
    on: vi.fn((event: string, callback: () => void) => {
      handlers.set(event, callback);
    }),
    off: vi.fn((event: string) => {
      handlers.delete(event);
    }),
    connect: vi.fn(() => {
      handlers.get('connect')?.();
    }),
    disconnect: vi.fn(),
  };
  return { handlers, fakeSocket };
});

vi.mock('socket.io-client', () => ({ io: vi.fn(() => fakeSocket) }));
vi.mock('@/features/settings/api', () => ({ getMe: vi.fn() }));

describe('Socket profile recovery', () => {
  let qc: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    vi.clearAllMocks();
    handlers.clear();
    qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    useAuthStore.getState().setUser({ ...mockUser, presence: 'offline' }, 'tok');
    vi.mocked(getMe).mockResolvedValue(mockUser);
  });

  it('subscribes before connecting and refreshes even a fresh signup profile', async () => {
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    renderHook(
      () => {
        useMe();
        useSocket();
      },
      { wrapper },
    );
    await waitFor(() => expect(qc.getQueryData(meKey)).toEqual(mockUser));
    await waitFor(() => expect(useAuthStore.getState().currentUser?.presence).toBe('online'));
    expect(getMe).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getMe).mock.calls[0]?.[0]).toBeInstanceOf(AbortSignal);
    expect(fakeSocket.on.mock.invocationCallOrder[2]).toBeLessThan(
      fakeSocket.connect.mock.invocationCallOrder[0]!,
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: meKey });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['messages'] });
  });

  it('recovers missed presence on reconnect alongside existing invalidations', async () => {
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    renderHook(
      () => {
        useMe();
        useSocket();
      },
      { wrapper },
    );
    await waitFor(() => expect(useAuthStore.getState().currentUser?.presence).toBe('online'));
    vi.mocked(getMe).mockResolvedValue({ ...mockUser, presence: 'dnd' });
    act(() => {
      handlers.get('disconnect')?.();
      handlers.get('connect')?.();
    });
    await waitFor(() => expect(useAuthStore.getState().currentUser?.presence).toBe('dnd'));
    expect(getMe).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['messages'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['notifications', 'count'] });
  });

  it('removes lifecycle handlers and disconnects on unmount', () => {
    const { unmount } = renderHook(() => useSocket(), { wrapper });
    unmount();
    expect(handlers.size).toBe(0);
    expect(fakeSocket.disconnect).toHaveBeenCalledTimes(1);
  });
});
