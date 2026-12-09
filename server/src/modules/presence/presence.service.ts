import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@prisma-module/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AppEvent } from '@events/app-events';
import { RedisService } from '@redis/redis.service';

@Injectable()
export class PresenceService {
  private readonly logger = new Logger(PresenceService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async increment(userId: string): Promise<void> {
    /* Increment connection count in Redis */
    const count = await this.redis.incr(`presence:${userId}`);

    /* Only transition on the first connection (0 → 1) */
    if (count === 1) {
      try {
        /* Check the user's prior status so we don't re-emit a no-op transition */
        const user = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { presence: true },
        });
        const priorStatus = user?.presence ?? 'OFFLINE';

        /* Commit before broadcasting so profile reads observe the transition. */
        if (priorStatus !== 'ONLINE') {
          await this.prisma.user.update({ where: { id: userId }, data: { presence: 'ONLINE' } });
          this.eventEmitter.emit(AppEvent.PresenceChanged, { userId, status: 'online' });
        }
      } catch (error) {
        this.logger.error(`Failed to mark ${userId} online: ${String(error)}`);
      }
    }
  }

  async decrement(userId: string): Promise<void> {
    /* Decrement connection count in Redis */
    const count = await this.redis.decr(`presence:${userId}`);

    /* If count becomes 0, wait grace period then recheck before marking offline */
    if (count === 0) {
      setTimeout(async () => {
        try {
          const finalCount = await this.redis.get(`presence:${userId}`);
          if (finalCount === '0') {
            await this.prisma.user.update({ where: { id: userId }, data: { presence: 'OFFLINE' } });
            this.eventEmitter.emit(AppEvent.PresenceChanged, { userId, status: 'offline' });
          }
        } catch (error) {
          this.logger.error(`Failed to mark ${userId} offline: ${String(error)}`);
        }
      }, 30000);
    }
  }
}
