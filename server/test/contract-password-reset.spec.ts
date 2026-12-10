import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ZodValidationPipe } from 'nestjs-zod';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/modules/auth/auth.service';
import { TokenService } from '../src/modules/auth/token.service';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';
import { hashToken, verifyPassword } from '../src/common/utils/hash';
import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';

async function bounded<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out waiting for test boundary')), 4000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

describe('Password reset HTTP contract', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let provider: Server;
  let fetchSpy: jest.SpyInstance;
  let providerStatus = 200;
  const emails: { to: string[]; subject: string; text: string }[] = [];
  const originalFetch = global.fetch;
  const user = {
    username: 'reset_alice',
    email: 'reset-alice@example.com',
    password: 'old-password123',
    acceptedTerms: true,
  };
  const generic = { message: 'If that email is registered, a reset link has been sent.' };
  const http = () => app.getHttpServer();
  const signup = () => request(http()).post('/api/auth/signup').send(user).expect(201);
  const requestReset = (email = user.email) =>
    request(http()).post('/api/auth/password-reset/request').send({ email });
  const confirm = (token: string, newPassword = 'new-password123') =>
    request(http()).post('/api/auth/password-reset/confirm').send({ token, newPassword });
  const lastToken = async () => {
    await app.get(AuthService).waitForPasswordResetDeliveries();
    const link = emails[emails.length - 1].text.match(/http[^\s]+/)?.[0];
    expect(link).toBeDefined();
    const url = new URL(link!);
    expect(url.origin + url.pathname).toBe('http://localhost:5173/reset-password');
    return url.searchParams.get('token')!;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ZodValidationPipe());
    app.use(cookieParser());
    await app.init();
    prisma = app.get(PrismaService);
    const config = app.get(ConfigService);
    config.set('email.apiKey', 'reset-test-api-key');
    config.set('email.from', 'reset@example.com');
    config.set('webOrigin', 'http://localhost:5173');
    provider = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on('end', () => {
        emails.push(JSON.parse(body));
        res.writeHead(providerStatus, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 'test-email-id' }));
      });
    });
    await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve));
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation((url, init) => {
      if (url !== 'https://api.resend.com/emails') throw new Error('Unexpected outbound URL');
      return originalFetch(
        `http://127.0.0.1:${(provider.address() as AddressInfo).port}/emails`,
        init,
      );
    });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    emails.length = 0;
    providerStatus = 200;
    app.get(ConfigService).set('email.apiKey', 'reset-test-api-key');
  });

  afterAll(async () => {
    fetchSpy?.mockRestore();
    if (prisma) await prisma.user.deleteMany();
    if (app) {
      await app.get(RedisService).quit();
      await app.close();
    }
    if (provider) {
      provider.closeAllConnections();
      await new Promise<void>((resolve) => provider.close(() => resolve()));
    }
  });

  it('accepts an unknown email without exposing whether an account exists', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/password-reset/request')
      .send({ email: 'unknown-reset@example.com' });
    expect(response.status).toBe(202);
    expect(response.body).toEqual({
      message: 'If that email is registered, a reset link has been sent.',
    });
  });

  it('rejects an unknown reset token with the documented error', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/password-reset/confirm')
      .send({ token: 'unknown-token', newPassword: 'new-password123' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('RESET_TOKEN_INVALID');
  });

  it('emails a single-use link, persists the new hash, and revokes all existing refresh sessions', async () => {
    const signedUp = await signup();
    const cookie = (signedUp.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const secondLogin = await request(http())
      .post('/api/auth/login')
      .send({ identifier: user.email, password: user.password })
      .expect(200);
    const secondCookie = (secondLogin.headers['set-cookie'] as unknown as string[])[0].split(
      ';',
    )[0];
    const response = await requestReset('RESET-ALICE@EXAMPLE.COM').expect(202);
    await app.get(AuthService).waitForPasswordResetDeliveries();
    expect(response.body).toEqual(generic);
    expect(emails).toHaveLength(1);
    expect(emails[0].to).toEqual([user.email]);
    const token = await lastToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const row = await prisma.token.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
    expect(row.tokenHash).not.toBe(token);
    expect(row.type).toBe('PASSWORD_RESET');
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(1700_000);

    const confirmed = await confirm(token).expect(204);
    expect(confirmed.text).toBe('');
    const account = await prisma.account.findUniqueOrThrow({ where: { email: user.email } });
    expect(account.passwordHash).toContain('$argon2id$');
    expect(await verifyPassword(account.passwordHash!, 'new-password123')).toBe(true);
    expect((await prisma.token.findUniqueOrThrow({ where: { id: row.id } })).usedAt).not.toBeNull();
    await request(http())
      .post('/api/auth/login')
      .send({ identifier: user.email, password: user.password })
      .expect(401);
    const refresh = await request(http())
      .post('/api/auth/refresh')
      .set('Cookie', cookie)
      .expect(401);
    expect(refresh.body.error.code).toBe('REFRESH_INVALID');
    await request(http()).post('/api/auth/refresh').set('Cookie', secondCookie).expect(401);
    await request(http())
      .post('/api/auth/login')
      .send({ identifier: user.email, password: 'new-password123' })
      .expect(200);
    const replay = await confirm(token).expect(400);
    expect(replay.body.error.code).toBe('RESET_TOKEN_INVALID');
  });

  it.each(['expired', 'used', 'revoked'] as const)(
    'rejects a %s token without changing the password',
    async (state) => {
      await signup();
      await requestReset().expect(202);
      const token = await lastToken();
      await prisma.token.update({
        where: { tokenHash: hashToken(token) },
        data:
          state === 'expired'
            ? { expiresAt: new Date(0) }
            : state === 'used'
              ? { usedAt: new Date() }
              : { revokedAt: new Date() },
      });
      const res = await confirm(token).expect(400);
      expect(res.body.error.code).toBe('RESET_TOKEN_INVALID');
      await request(http())
        .post('/api/auth/login')
        .send({ identifier: user.email, password: user.password })
        .expect(200);
    },
  );

  it('rejects refresh tokens used as password-reset tokens', async () => {
    const signedUp = await signup();
    const cookie = (signedUp.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const response = await confirm(decodeURIComponent(cookie.slice('refreshToken='.length))).expect(
      400,
    );
    expect(response.body.error.code).toBe('RESET_TOKEN_INVALID');
  });

  it('allows only one concurrent confirmation to change the password', async () => {
    await signup();
    await requestReset().expect(202);
    const token = await lastToken();
    const responses = await Promise.all([
      confirm(token, 'winner-one123'),
      confirm(token, 'winner-two123'),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([204, 400]);
    expect(responses.find((r) => r.status === 400)!.body.error.code).toBe('RESET_TOKEN_INVALID');
    const winningPassword = responses[0].status === 204 ? 'winner-one123' : 'winner-two123';
    await request(http())
      .post('/api/auth/login')
      .send({ identifier: user.email, password: winningPassword })
      .expect(200);
  });

  it('invalidates other outstanding reset links after a successful reset', async () => {
    await signup();
    await requestReset().expect(202);
    const first = await lastToken();
    await requestReset().expect(202);
    const second = await lastToken();
    expect(first).not.toBe(second);
    await confirm(second).expect(204);
    await confirm(first).expect(400);
  });

  it('revokes a replacement refresh session created while reset waits for an in-flight rotation', async () => {
    const signedUp = await signup();
    const cookie = (signedUp.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    await requestReset().expect(202);
    const token = await lastToken();
    let releaseSigning!: () => void;
    let signingReached!: () => void;
    const reached = new Promise<void>((resolve) => {
      signingReached = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseSigning = resolve;
    });
    const jwt = app.get(JwtService);
    const originalSign = jwt.signAsync.bind(jwt);
    const signing = jest.spyOn(jwt, 'signAsync').mockImplementation(async (payload, options) => {
      if (typeof payload === 'object' && 'jti' in payload) {
        signingReached();
        await release;
      }
      return originalSign(payload, options);
    });
    const rotating = request(http())
      .post('/api/auth/refresh')
      .set('Cookie', cookie)
      .then((r) => r);
    let resetting: Promise<request.Response> | undefined;
    try {
      await bounded(reached);
      resetting = confirm(token).then((r) => r);
      // Observe the reset actually waiting on the account lock, rather than relying on a sleep.
      const deadline = Date.now() + 3000;
      let blocked = false;
      while (Date.now() < deadline) {
        const rows = await prisma.$queryRaw<{ blocked: boolean }[]>`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock') AS blocked`;
        if (rows[0].blocked) {
          blocked = true;
          break;
        }
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      expect(blocked).toBe(true);
      releaseSigning();
      const [rotated, reset] = await Promise.all([rotating, resetting]);
      expect(rotated.status).toBe(200);
      expect(reset.status).toBe(204);
      const replacementCookie = (rotated.headers['set-cookie'] as unknown as string[])[0].split(
        ';',
      )[0];
      await request(http()).post('/api/auth/refresh').set('Cookie', replacementCookie).expect(401);
      expect(await prisma.token.count({ where: { type: 'REFRESH', revokedAt: null } })).toBe(0);
    } finally {
      releaseSigning();
      await Promise.allSettled([rotating, ...(resetting ? [resetting] : [])]);
      signing.mockRestore();
    }
  });

  it('rejects a refresh principal validated before reset when rotation starts after reset', async () => {
    const signedUp = await signup();
    const row = await prisma.token.findFirstOrThrow({ where: { type: 'REFRESH' } });
    await requestReset().expect(202);
    await confirm(await lastToken()).expect(204);
    await expect(
      app.get(TokenService).rotateRefresh(signedUp.body.user.id, row.id),
    ).rejects.toMatchObject({ status: 401 });
    expect(await prisma.token.count({ where: { type: 'REFRESH', revokedAt: null } })).toBe(0);
  });

  it('rejects a login whose old password was verified before a concurrent reset', async () => {
    await signup();
    await requestReset().expect(202);
    const token = await lastToken();
    const tokens = app.get(TokenService);
    const issue = tokens.issuePair.bind(tokens);
    let releaseLogin!: () => void;
    let loginReached!: () => void;
    const reached = new Promise<void>((resolve) => {
      loginReached = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseLogin = resolve;
    });
    const issuing = jest.spyOn(tokens, 'issuePair').mockImplementationOnce(async (...args) => {
      loginReached();
      await release;
      return issue(...args);
    });
    const loggingIn = request(http())
      .post('/api/auth/login')
      .send({ identifier: user.email, password: user.password })
      .then((r) => r);
    try {
      await bounded(reached);
      await confirm(token).expect(204);
      releaseLogin();
      const response = await loggingIn;
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(await prisma.token.count({ where: { type: 'REFRESH', revokedAt: null } })).toBe(0);
    } finally {
      releaseLogin();
      await loggingIn;
      issuing.mockRestore();
    }
  });

  it('rolls back token consumption and session revocation when password persistence fails', async () => {
    await signup();
    await requestReset().expect(202);
    const token = await lastToken();
    // Simulate a missing credential row using the real database, forcing the transaction to fail.
    await prisma.account.deleteMany();
    await confirm(token).expect(404);
    const row = await prisma.token.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
    expect(row.usedAt).toBeNull();
    expect(await prisma.token.count({ where: { type: 'REFRESH', revokedAt: null } })).toBe(1);
  });

  it.each(['provider failure', 'missing credentials'])(
    'keeps responses uniform on %s and discards undelivered links',
    async (failure) => {
      await signup();
      if (failure === 'provider failure') providerStatus = 500;
      else app.get(ConfigService).set('email.apiKey', '');
      const known = await requestReset().expect(202);
      const unknown = await requestReset('unknown-reset@example.com').expect(202);
      await app.get(AuthService).waitForPasswordResetDeliveries();
      expect(known.body).toEqual(unknown.body);
      expect(known.body).toEqual(generic);
      expect(await prisma.token.count({ where: { type: 'PASSWORD_RESET' } })).toBe(0);
    },
  );

  it('validates input and leaves a usable token after rejecting a weak password', async () => {
    await requestReset('bad-email').expect(422);
    await signup();
    await requestReset().expect(202);
    const token = await lastToken();
    const weak = await confirm(token, 'short').expect(422);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
    await confirm(token).expect(204);
    await confirm('').expect(422);
  });
});

describe('Password reset rate limits', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ZodValidationPipe());
    await app.init();
  });
  afterAll(async () => {
    if (app) {
      await app.get(RedisService).quit();
      await app.close();
    }
  });

  it.each(['request', 'confirm'])(
    'limits the %s endpoint to 10 requests per minute',
    async (endpoint) => {
      for (let i = 0; i < 10; i++) {
        const response = await request(app.getHttpServer())
          .post(`/api/auth/password-reset/${endpoint}`)
          .send(
            endpoint === 'request'
              ? { email: 'unknown-reset@example.com' }
              : { token: 'invalid', newPassword: 'password123' },
          );
        expect(response.status).toBe(endpoint === 'request' ? 202 : 400);
      }
      const limited = await request(app.getHttpServer())
        .post(`/api/auth/password-reset/${endpoint}`)
        .send(
          endpoint === 'request'
            ? { email: 'unknown-reset@example.com' }
            : { token: 'invalid', newPassword: 'password123' },
        );
      expect(limited.status).toBe(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
    },
  );
});
