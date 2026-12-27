import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  REMINDER_AFTER_DAYS,
  REMINDER_GAP_DAYS,
  REMINDER_STOP_DAYS,
  type PracticeReminders,
  type SetPracticeReminders,
} from '@candela/shared';
import { DataSource } from 'typeorm';
import { readTimeZone } from '../common/time-zone';
import { PatientProfile } from '../entities/patient-profile.entity';
import type { User } from '../entities/user.entity';
import { mailBaseUrl, renderMail } from '../mail/mail-template';
import { MailService } from '../mail/mail.service';

const CHECK_EVERY_MS = 30 * 60 * 1000;
/** Emails go out between these hours, on the Spark's own clock. */
const FROM_HOUR = 17;
const TO_HOUR = 20;

@Injectable()
export class RemindersService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(RemindersService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  /** Only the live server sends: a developer's computer may share its database. */
  onApplicationBootstrap() {
    if (process.env.NODE_ENV !== 'production') return;
    this.timer = setInterval(() => {
      this.sendDue().catch((err) => this.logger.error(`Reminder check failed: ${err instanceof Error ? err.name : 'unknown'}`));
    }, CHECK_EVERY_MS);
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async read(user: User): Promise<PracticeReminders> {
    const patient = await this.db.getRepository(PatientProfile).findOneOrFail({ where: { userId: user.id } });
    return { on: patient.remindersOnAt != null };
  }

  async set(user: User, { on, timeZone }: SetPracticeReminders): Promise<PracticeReminders> {
    // `reminderSentAt` stays, so switching off and on again cannot bring a second email early.
    await this.db
      .getRepository(PatientProfile)
      .update({ userId: user.id }, on ? { remindersOnAt: new Date(), reminderTimeZone: readTimeZone(timeZone) } : { remindersOnAt: null });
    return { on };
  }

  /** Marks everyone who is due before sending, so that two servers can never email the same person twice. */
  async sendDue(now = new Date()): Promise<number> {
    const [due]: [Array<{ email: string; name: string }>, number] = await this.db.query(
      `UPDATE patients p SET reminder_sent_at = $1::timestamptz
       FROM users u
       WHERE u.id = p.user_id AND p.reminders_on_at IS NOT NULL AND p.account_activated_at IS NOT NULL
         AND EXTRACT(HOUR FROM $1::timestamptz AT TIME ZONE p.reminder_time_zone) >= $2
         AND EXTRACT(HOUR FROM $1::timestamptz AT TIME ZONE p.reminder_time_zone) < $3
         AND (p.reminder_sent_at IS NULL OR
           ($1::timestamptz AT TIME ZONE p.reminder_time_zone)::date - (p.reminder_sent_at AT TIME ZONE p.reminder_time_zone)::date >= $4)
         AND EXISTS (SELECT 1 FROM prescriptions rx WHERE rx.patient_id = p.user_id)
         AND (
           SELECT ($1::timestamptz AT TIME ZONE p.reminder_time_zone)::date
             - (GREATEST(MAX(s.recorded_at), p.reminders_on_at) AT TIME ZONE p.reminder_time_zone)::date
           FROM game_sessions s WHERE s.patient_id = p.user_id
         ) BETWEEN $5 AND $6
       RETURNING u.email, u.name`,
      [now, FROM_HOUR, TO_HOUR, REMINDER_GAP_DAYS, REMINDER_AFTER_DAYS, REMINDER_STOP_DAYS],
    );
    let sent = 0;
    for (const person of due) {
      try {
        if (await this.mail.send({ to: person.email, ...this.email(person.name) })) sent += 1;
      } catch {
        // Counted below. The next reminder tries again.
      }
    }
    if (due.length > 0) this.logger.log(`Practice reminders: ${due.length} due, ${sent} sent`);
    return sent;
  }

  private email(name: string) {
    const site = mailBaseUrl(this.config);
    return {
      subject: 'Time for a little practice?',
      ...renderMail(this.config, {
        preview: 'Your activities are ready when you are.',
        heading: 'Your activities are ready',
        greeting: `Hello ${name},`,
        paragraphs: ['You have not practised for a few days. A few minutes today is a good way to start again.'],
        action: { label: 'Open my plan', url: `${site}/dashboard?page=plan` },
        notes: ['Practice at home adds to your therapy. It does not replace it. If your doctor told you to rest, follow their advice.'],
        footer: `You turned these reminders on. To stop them, open Settings: ${site}/dashboard?page=settings`,
      }),
    };
  }
}
