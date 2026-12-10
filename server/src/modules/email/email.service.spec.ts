import { ConfigService } from '@nestjs/config';
import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { EmailService } from './email.service';

describe('EmailService Resend transport', () => {
  let server: Server;
  let service: EmailService;
  let fetchSpy: jest.SpyInstance;
  let status: number;
  let timeoutMs: number;
  let received: { url?: string; authorization?: string; body: unknown };
  const originalFetch = global.fetch;

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on('end', () => {
        received = {
          url: req.url,
          authorization: req.headers.authorization,
          body: JSON.parse(body),
        };
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify(
            status === 200 ? { id: 'email-id' } : { message: 'private-provider-details' },
          ),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  });

  beforeEach(() => {
    status = 200;
    timeoutMs = 1000;
    const values: Record<string, unknown> = {
      'email.apiKey': 'test-api-key',
      'email.from': 'reset@example.com',
    };
    service = new EmailService({
      get: (key: string) => (key === 'email.timeoutMs' ? timeoutMs : values[key]),
    } as ConfigService);
    // Exercise real HTTP serialization against a task-local server, never a real inbox.
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation((url, init) => {
      expect(url).toBe('https://api.resend.com/emails');
      return originalFetch(
        `http://127.0.0.1:${(server.address() as AddressInfo).port}/emails`,
        init,
      );
    });
  });

  afterEach(() => fetchSpy.mockRestore());
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  const message = {
    to: 'alice@example.com',
    subject: 'Reset password',
    text: 'A private reset link',
  };

  it('sends an authenticated Resend-compatible HTTP request', async () => {
    await service.send(message);
    expect(received).toEqual({
      url: '/emails',
      authorization: 'Bearer test-api-key',
      body: {
        from: 'reset@example.com',
        to: ['alice@example.com'],
        subject: message.subject,
        text: message.text,
      },
    });
  });

  it.each([401, 429, 500])(
    'rejects provider HTTP %s without leaking provider details',
    async (code) => {
      status = code;
      await expect(service.send(message)).rejects.toThrow('Email delivery failed');
    },
  );

  it('sanitizes network errors', async () => {
    fetchSpy.mockRejectedValue(new Error('test-api-key private reset link'));
    await expect(service.send(message)).rejects.toEqual(new Error('Email delivery failed'));
  });

  it('aborts a stalled provider request within its configured timeout', async () => {
    timeoutMs = 20;
    fetchSpy.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('timed out')), {
            once: true,
          });
        }),
    );
    await expect(service.send(message)).rejects.toThrow('Email delivery failed');
    expect(fetchSpy.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it('refuses delivery with blank credentials without making an HTTP request', async () => {
    service = new EmailService({ get: () => '' } as unknown as ConfigService);
    await expect(service.send(message)).rejects.toThrow('Email service is not configured');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
