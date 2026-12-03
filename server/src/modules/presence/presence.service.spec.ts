import { EventEmitter2 } from '@nestjs/event-emitter';
import { Logger } from '@nestjs/common';
import { AppEvent } from '@events/app-events';
import { PrismaService } from '@prisma-module/prisma.service';
import { RedisService } from '@redis/redis.service';
import { PresenceService } from './presence.service';

describe('Connection-driven presence', () => {
  const redis = { incr: jest.fn(), decr: jest.fn(), get: jest.fn() };
  const user = { findUnique: jest.fn(), update: jest.fn() };
  const events = { emit: jest.fn() };
  let service: PresenceService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    redis.incr.mockResolvedValue(1);
    redis.decr.mockResolvedValue(0);
    redis.get.mockResolvedValue('0');
    user.findUnique.mockResolvedValue({ presence: 'OFFLINE' });
    user.update.mockResolvedValue({});
    service = new PresenceService(
      redis as unknown as RedisService,
      { user } as unknown as PrismaService,
      events as unknown as EventEmitter2,
    );
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('commits Online before broadcasting the first connection', async () => {
    let commit!: () => void;
    user.update.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          commit = resolve;
        }),
    );
    const connecting = service.increment('alice');
    await Promise.resolve();
    await Promise.resolve();
    expect(user.update).toHaveBeenCalledWith({
      where: { id: 'alice' },
      data: { presence: 'ONLINE' },
    });
    expect(events.emit).not.toHaveBeenCalled();
    commit();
    await connecting;
    expect(events.emit).toHaveBeenCalledWith(AppEvent.PresenceChanged, {
      userId: 'alice',
      status: 'online',
    });
  });

  it.each(['ONLINE', 'extra connection'])(
    'does not emit redundant transitions: %s',
    async (scenario) => {
      if (scenario === 'ONLINE') user.findUnique.mockResolvedValue({ presence: 'ONLINE' });
      else redis.incr.mockResolvedValue(2);
      await service.increment('alice');
      expect(user.update).not.toHaveBeenCalled();
      expect(events.emit).not.toHaveBeenCalled();
    },
  );

  it('logs a failed Online write without broadcasting success', async () => {
    user.update.mockRejectedValue(new Error('database unavailable'));
    await service.increment('alice');
    expect(events.emit).not.toHaveBeenCalled();
    expect(Logger.prototype.error).toHaveBeenCalled();
  });

  it('waits for the grace period and Offline commit before broadcasting', async () => {
    let commit!: () => void;
    user.update.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          commit = resolve;
        }),
    );
    await service.decrement('alice');
    await jest.advanceTimersByTimeAsync(29_999);
    expect(user.update).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(user.update).toHaveBeenCalledWith({
      where: { id: 'alice' },
      data: { presence: 'OFFLINE' },
    });
    expect(events.emit).not.toHaveBeenCalled();
    commit();
    await Promise.resolve();
    expect(events.emit).toHaveBeenCalledWith(AppEvent.PresenceChanged, {
      userId: 'alice',
      status: 'offline',
    });
  });

  it.each(['another tab', 'reconnected'])(
    'stays online when there is still a connection: %s',
    async (scenario) => {
      if (scenario === 'another tab') redis.decr.mockResolvedValue(1);
      else redis.get.mockResolvedValue('1');
      await service.decrement('alice');
      await jest.advanceTimersByTimeAsync(30_000);
      expect(user.update).not.toHaveBeenCalled();
      expect(events.emit).not.toHaveBeenCalled();
    },
  );

  it('logs a failed Offline write without broadcasting or rejecting the timer', async () => {
    user.update.mockRejectedValue(new Error('database unavailable'));
    await service.decrement('alice');
    await jest.advanceTimersByTimeAsync(30_000);
    expect(events.emit).not.toHaveBeenCalled();
    expect(Logger.prototype.error).toHaveBeenCalled();
  });
});
