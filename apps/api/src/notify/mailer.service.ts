import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

const SEND_TIMEOUT_MS = 4_000;

/**
 * Tells the admin by email that something waits for approval. Best effort: a failure is logged
 * and never fails the request. Off unless RESEND_API_KEY and ADMIN_NOTIFY_EMAIL are set.
 */
@Injectable()
export class MailerService {
  private readonly log = new Logger(MailerService.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  get enabled(): boolean {
    return Boolean(this.env.RESEND_API_KEY && this.env.ADMIN_NOTIFY_EMAIL);
  }

  /** Lines of plain text; the dashboard's admin page link is added at the end. */
  async notifyAdmin(subject: string, lines: string[]): Promise<void> {
    if (!this.enabled) return;
    const link = `${this.env.WEB_ORIGIN.replace(/\/$/, '')}/admin`;
    const text = [...lines, '', `לאישור: ${link}`].join('\n');
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.env.RESEND_API_KEY}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: this.env.MAIL_FROM,
          to: [this.env.ADMIN_NOTIFY_EMAIL],
          subject,
          text,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      if (!res.ok) this.log.warn(`Admin email refused: HTTP ${res.status}`);
    } catch (e) {
      this.log.warn(`Admin email failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
