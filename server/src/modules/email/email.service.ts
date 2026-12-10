import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Transactional email delivery through Resend. Never include provider errors in logs. */
@Injectable()
export class EmailService {
  constructor(private readonly config: ConfigService) {}

  async send(message: EmailMessage): Promise<void> {
    const apiKey = this.config.get<string>('email.apiKey');
    const from = this.config.get<string>('email.from');
    if (!apiKey || !from) throw new Error('Email service is not configured');

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
        signal: AbortSignal.timeout(this.config.get<number>('email.timeoutMs') ?? 5000),
      });
      // Read/cancel the response so the underlying connection can be released.
      await response.body?.cancel();
      if (!response.ok) throw new Error('Email delivery failed');
    } catch {
      // Provider errors may contain recipient addresses, request bodies, or API keys.
      throw new Error('Email delivery failed');
    }
  }
}
