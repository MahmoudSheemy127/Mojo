// src/prisma/prisma.service.ts
import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

/**
 * Prisma 7 requires a driver adapter for a direct database connection — the
 * datasource URL no longer lives in schema.prisma. We build a `pg` adapter from
 * DATABASE_URL and hand it to PrismaClient.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly shutdownTasks: (() => Promise<void>)[] = [];

  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Prisma connected');
  }

  async onModuleDestroy(): Promise<void> {
    // Background work must finish before the database connection is closed,
    // regardless of Nest's module destruction order.
    for (const task of this.shutdownTasks) await task();
    await this.$disconnect();
  }

  registerShutdownTask(task: () => Promise<void>): void {
    this.shutdownTasks.push(task);
  }
}
