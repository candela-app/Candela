import { HttpException, HttpStatus, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { renderMail } from '../mail/mail-template';
import { MailService } from '../mail/mail.service';
import { CONTACT_TOPICS, ContactMessageDto } from './contact.dto';

const HOUR_MS = 60 * 60 * 1000;
export const MAX_PER_SENDER_PER_HOUR = 3;
/** Keeps spam from using up the daily email allowance that password resets and invitations share. */
export const MAX_PER_DAY = 40;

@Injectable()
export class ContactService {
  // In memory, so the counts restart with the server. Enough for one instance.
  private recent: Array<{ email: string; at: number }> = [];

  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  async send(dto: ContactMessageDto): Promise<{ ok: true }> {
    if (dto.website) return { ok: true };

    const inbox = [this.config.get('CONTACT_INBOX_EMAIL'), this.config.get('MAIL_FROM')].find(
      (value): value is string => typeof value === 'string' && value.trim() !== '',
    );
    if (!inbox) throw this.unavailable();

    const entry = this.reserve(dto.email.toLowerCase());
    const topic = CONTACT_TOPICS[dto.topic];
    const name = dto.name.replace(/\s+/g, ' ');
    let sent = false;
    try {
      sent = await this.mail.send({
        to: inbox.trim(),
        replyTo: dto.email,
        subject: `Contact form: ${topic} (${name})`,
        ...renderMail(this.config, {
          preview: `${name} sent a message from the website.`,
          heading: 'New message from the website',
          details: [
            { label: 'Name', value: name },
            { label: 'Email', value: dto.email },
            { label: 'About', value: topic },
          ],
          paragraphs: dto.message.split(/\r?\n/).filter((line) => line.trim() !== ''),
          footer: 'Reply to this email to answer the sender directly.',
        }),
      });
    } finally {
      // A message that was not sent should not use up the sender's tries.
      if (!sent) this.recent = this.recent.filter((item) => item !== entry);
    }
    if (!sent) throw this.unavailable();
    return { ok: true };
  }

  private reserve(email: string) {
    const now = Date.now();
    this.recent = this.recent.filter((item) => now - item.at < 24 * HOUR_MS);
    const fromSender = this.recent.filter((item) => item.email === email && now - item.at < HOUR_MS);
    if (fromSender.length >= MAX_PER_SENDER_PER_HOUR) {
      throw new HttpException(
        'You have sent several messages already. Please wait an hour before sending another.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (this.recent.length >= MAX_PER_DAY) {
      throw new HttpException(
        'We cannot take more messages today. Please try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const entry = { email, at: now };
    this.recent.push(entry);
    return entry;
  }

  private unavailable() {
    return new ServiceUnavailableException('We could not send your message. Please try again in a few minutes.');
  }
}
