import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { renderMail } from '../mail/mail-template';
import { MailService } from '../mail/mail.service';

const HOUR_MS = 60 * 60 * 1000;
/** Keeps a bad day from using up the email allowance that password resets and invitations share. */
export const MAX_ALERTS_PER_DAY = 10;

/** No message, address, body or user: error texts can contain personal details. */
export type ErrorAlert = { source: 'Server' | 'Web app'; place: string; kind: string };

@Injectable()
export class ErrorAlertsService {
  private readonly logger = new Logger(ErrorAlertsService.name);
  // In memory, so the counts restart with the server. Enough for one instance.
  private sent: Array<{ key: string; at: number }> = [];

  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  /** Never throws. The same problem is emailed at most once an hour. */
  async report(alert: ErrorAlert): Promise<void> {
    this.logger.error(`${alert.source} error: ${alert.kind} at ${alert.place}`);
    const to = this.config.get<string>('ERROR_ALERT_EMAIL')?.trim();
    if (!to) return;

    const now = Date.now();
    const key = `${alert.source}|${alert.kind}|${alert.place}`;
    this.sent = this.sent.filter((item) => now - item.at < 24 * HOUR_MS);
    if (this.sent.length >= MAX_ALERTS_PER_DAY) return;
    if (this.sent.some((item) => item.key === key && now - item.at < HOUR_MS)) return;
    this.sent.push({ key, at: now });

    try {
      await this.mail.send({
        to,
        subject: `Kandela error: ${alert.place}`,
        ...renderMail(this.config, {
          preview: `${alert.kind} at ${alert.place}`,
          heading: 'Something went wrong in Kandela',
          details: [
            { label: 'Part', value: alert.source },
            { label: 'Where', value: alert.place },
            { label: 'Problem', value: alert.kind },
            { label: 'Time (UTC)', value: new Date(now).toISOString().slice(0, 16).replace('T', ' ') },
          ],
          paragraphs: ['Check the server log at this time for the full details.'],
          notes: ['The same problem is emailed at most once an hour.'],
        }),
      });
    } catch (err) {
      this.logger.warn(`Error alert was not sent (${err instanceof Error ? err.name : 'unknown error'})`);
    }
  }
}
