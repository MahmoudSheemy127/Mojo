import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { JwtService } from '@nestjs/jwt';
import { hashToken, verifyPassword } from '../../common/utils/hash';

describe('Password reset security boundaries', () => {
  it('accepts requests without waiting for account lookup and drains delivery before database shutdown', async () => {
    let resolveLookup!: (account: null) => void;
    const lookup = new Promise<null>((resolve) => {
      resolveLookup = resolve;
    });
    const shutdownTasks: (() => Promise<void>)[] = [];
    const prisma = {
      account: { findUnique: jest.fn().mockReturnValue(lookup) },
      registerShutdownTask: (task: () => Promise<void>) => shutdownTasks.push(task),
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      {} as TokenService,
      {} as EmailService,
      new ConfigService(),
    );
    service.onModuleInit();
    await service.requestPasswordReset('unknown@example.com');
    // If accepting requests awaited the lookup, the assertion above would time out.
    expect(shutdownTasks).toHaveLength(1);
    let drained = false;
    const shutdown = shutdownTasks[0]().then(() => {
      drained = true;
    });
    await Promise.resolve();
    expect(drained).toBe(false);
    resolveLookup(null);
    await shutdown;
    expect(drained).toBe(true);
    // Once shutdown begins, no new background database work is accepted.
    await service.requestPasswordReset('another@example.com');
    expect(prisma.account.findUnique).toHaveBeenCalledTimes(1);
    await service.onModuleDestroy();
  });

  it('returns before a registered account email provider finishes, then drains successful delivery', async () => {
    let finishDelivery!: () => void;
    const pending = new Promise<void>((resolve) => {
      finishDelivery = resolve;
    });
    const prisma = {
      account: {
        findUnique: jest.fn().mockResolvedValue({ userId: 'u1', email: 'alice@example.com' }),
      },
    };
    const tokens = { issuePasswordReset: jest.fn().mockResolvedValue('private-token') };
    const email = { send: jest.fn().mockReturnValue(pending) };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      tokens as unknown as TokenService,
      email as unknown as EmailService,
      new ConfigService({ webOrigin: 'https://example.com' }),
    );
    await service.requestPasswordReset('alice@example.com');
    // Allow promise continuations to reach the provider; there is no timing sleep.
    await Promise.resolve();
    await Promise.resolve();
    expect(email.send).toHaveBeenCalledTimes(1);
    let drained = false;
    const draining = service.waitForPasswordResetDeliveries().then(() => {
      drained = true;
    });
    await Promise.resolve();
    expect(drained).toBe(false);
    finishDelivery();
    await draining;
    await service.waitForPasswordResetDeliveries();
    expect(drained).toBe(true);
  });

  it('generates distinct random tokens, persisting only hashes and a configured expiry', async () => {
    const create = jest.fn().mockResolvedValue({});
    const tokens = new TokenService(
      new JwtService(),
      { token: { create } } as unknown as PrismaService,
      new ConfigService({ passwordReset: { ttl: 60 } }),
    );
    const first = await tokens.issuePasswordReset('user-id');
    const second = await tokens.issuePasswordReset('user-id');
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).not.toBe(first);
    const stored = create.mock.calls[0][0].data;
    expect(stored.tokenHash).toBe(hashToken(first));
    expect(stored.userId).toBe('user-id');
    expect(stored.expiresAt.getTime() - Date.now()).toBeGreaterThan(59000);
    expect(stored.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(60000);
  });

  it('logs delivery and cleanup failures without tokens, passwords, recipients, or provider details', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const tokens = {
        issuePasswordReset: jest.fn().mockResolvedValue('private-reset-token'),
        discardPasswordReset: jest.fn().mockRejectedValue(new Error('private-reset-token')),
      };
      const email = {
        send: jest.fn().mockRejectedValue(new Error('private-api-key alice@example.com')),
      };
      const prisma = {
        account: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ userId: 'user-id', email: 'alice@example.com' }),
        },
      };
      const service = new AuthService(
        prisma as unknown as PrismaService,
        tokens as unknown as TokenService,
        email as unknown as EmailService,
        new ConfigService({ webOrigin: 'https://example.com' }),
      );
      await expect(service.requestPasswordReset('ALICE@example.com')).resolves.toBeUndefined();
      await service.waitForPasswordResetDeliveries();
      expect(tokens.discardPasswordReset).toHaveBeenCalledWith('private-reset-token');
      expect(log).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(log.mock.calls)).not.toMatch(
        /private-reset-token|private-api-key|alice@example.com/,
      );
    } finally {
      log.mockRestore();
    }
  });

  it('hashes the new password before passing it to the transactional reset operation', async () => {
    const tokens = { resetPassword: jest.fn() };
    const service = new AuthService(
      {} as PrismaService,
      tokens as unknown as TokenService,
      {} as EmailService,
      new ConfigService(),
    );
    await service.confirmPasswordReset('private-token', 'new-password123');
    const [token, hash] = tokens.resetPassword.mock.calls[0];
    expect(token).toBe('private-token');
    expect(hash).toContain('$argon2id$');
    expect(await verifyPassword(hash, 'new-password123')).toBe(true);
  });
});
