// src/modules/auth/token.service.ts
import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { hashToken } from '../../common/utils/hash';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

/**
 * Owns the token lifecycle. Access tokens are stateless JWTs; refresh tokens are
 * JWTs whose deterministic hash is persisted in `Token (type=REFRESH)` so they
 * can be rotated and revoked. Raw tokens are never stored — only their hash.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async issuePair(userId: string, expectedPasswordHash?: string): Promise<TokenPair> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAccount(tx, userId);
      if (expectedPasswordHash !== undefined) {
        const account = await tx.account.findUnique({ where: { userId } });
        if (account?.passwordHash !== expectedPasswordHash) {
          throw new UnauthorizedException({
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid credentials',
          });
        }
      }
      return (await this.signAndStore(userId, tx)).pair;
    });
  }

  /** Mint a fresh pair, then revoke the old refresh token and chain it forward. */
  async rotateRefresh(userId: string, oldTokenId: string): Promise<TokenPair> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAccount(tx, userId);
      // The strategy may have validated this principal before a password reset.
      const old = await tx.token.findUnique({ where: { id: oldTokenId } });
      if (
        !old ||
        old.userId !== userId ||
        old.type !== 'REFRESH' ||
        old.revokedAt !== null ||
        old.expiresAt.getTime() <= Date.now()
      ) {
        throw new UnauthorizedException({
          code: 'REFRESH_INVALID',
          message: 'Refresh token invalid or expired',
        });
      }
      const { pair, tokenId } = await this.signAndStore(userId, tx);
      await tx.token.update({
        where: { id: oldTokenId },
        data: { revokedAt: new Date(), replacedById: tokenId },
      });
      return pair;
    });
  }

  /** Revoke a single refresh token (logout). No-op if already revoked. */
  async revoke(tokenId: string): Promise<void> {
    await this.prisma.token.updateMany({
      where: { id: tokenId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Revoke every live refresh token for a user (logout-everywhere). */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.token.updateMany({
      where: { userId, type: 'REFRESH', revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async issuePasswordReset(userId: string): Promise<string> {
    const raw = randomBytes(32).toString('hex');
    const ttl = this.config.get<number>('passwordReset.ttl') ?? 1800;
    await this.prisma.token.create({
      data: {
        userId,
        type: 'PASSWORD_RESET',
        tokenHash: hashToken(raw),
        expiresAt: new Date(Date.now() + ttl * 1000),
      },
    });
    return raw;
  }

  /** Discard a link when its email was not accepted by the provider. */
  async discardPasswordReset(raw: string): Promise<void> {
    await this.prisma.token.deleteMany({
      where: { tokenHash: hashToken(raw), type: 'PASSWORD_RESET', usedAt: null },
    });
  }

  async resetPassword(raw: string, passwordHash: string): Promise<void> {
    const invalid = () =>
      new BadRequestException({
        code: 'RESET_TOKEN_INVALID',
        message: 'Reset token is invalid or expired',
      });
    await this.prisma.$transaction(async (tx) => {
      const token = await tx.token.findUnique({ where: { tokenHash: hashToken(raw) } });
      if (!token || token.type !== 'PASSWORD_RESET') throw invalid();
      await this.lockAccount(tx, token.userId);

      // A conditional write claims the token, including under concurrent requests.
      // If any subsequent write fails, the claim rolls back with the password.
      const now = new Date();
      const claimed = await tx.token.updateMany({
        where: {
          id: token.id,
          type: 'PASSWORD_RESET',
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) throw invalid();

      await tx.account.update({ where: { userId: token.userId }, data: { passwordHash } });
      await tx.token.updateMany({
        where: { userId: token.userId, type: 'REFRESH', revokedAt: null },
        data: { revokedAt: now },
      });
      // Other outstanding reset emails cannot undo this password change.
      await tx.token.updateMany({
        where: { userId: token.userId, type: 'PASSWORD_RESET', usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }

  private async lockAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    // Serialize reset, refresh, and login issuance for this user. Always lock the
    // account before token rows so concurrent reset links use the same lock order.
    await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "userId" = ${userId} FOR UPDATE`;
  }

  private async signAndStore(
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ pair: TokenPair; tokenId: string }> {
    const accessToken = await this.jwt.signAsync(
      { sub: userId },
      {
        secret: this.config.get<string>('jwt.accessSecret'),
        expiresIn: this.config.get<number>('jwt.accessTtl'),
      },
    );

    const jti = randomUUID();
    const refreshTtl = this.config.get<number>('jwt.refreshTtl') as number;
    const refreshToken = await this.jwt.signAsync(
      { sub: userId, jti },
      { secret: this.config.get<string>('jwt.refreshSecret'), expiresIn: refreshTtl },
    );

    await tx.token.create({
      data: {
        id: jti,
        userId,
        type: 'REFRESH',
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + refreshTtl * 1000),
      },
    });

    return { pair: { accessToken, refreshToken }, tokenId: jti };
  }
}
