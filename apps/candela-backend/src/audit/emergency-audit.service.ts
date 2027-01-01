import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { isKandelaStaff } from '../common/staff-access';
import { EmergencyAuditLog } from '../entities/emergency-audit-log.entity';
import { User } from '../entities/user.entity';
import { MailService } from '../mail/mail.service';
import { renderMail } from '../mail/mail-template';

export type EmergencyAuditInput = {
  actor: User;
  organizationId?: string | null;
  resourceType: string;
  resourceId?: string | null;
  action: string;
  /** Null for routine actions, which do not ask for a reason. */
  reason: string | null;
  outcome: 'success' | 'failure';
  correlationId?: string | null;
  errorMessage?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  /** When true, email hospital admins for the organisation (mutations only). */
  notifyHospitalAdmins?: boolean;
};

@Injectable()
export class EmergencyAuditService {
  constructor(
    @InjectRepository(EmergencyAuditLog)
    private readonly logs: Repository<EmergencyAuditLog>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  async record(input: EmergencyAuditInput): Promise<EmergencyAuditLog> {
    const row = await this.logs.save(
      this.logs.create({
        actorUserId: input.actor.id,
        actorRole: input.actor.role,
        organizationId: input.organizationId ?? null,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        action: input.action,
        reason: input.reason,
        outcome: input.outcome,
        correlationId: input.correlationId ?? randomUUID(),
        errorMessage: input.errorMessage ? input.errorMessage.slice(0, 2000) : null,
        beforeJson: input.before ?? null,
        afterJson: input.after ?? null,
      }),
    );

    if (
      input.notifyHospitalAdmins &&
      input.outcome === 'success' &&
      input.organizationId &&
      isKandelaStaff(input.actor)
    ) {
      await this.notifyOrgAdmins(input.organizationId, input.action, row.id);
    }

    return row;
  }

  /** Runs the action and records whether it worked. */
  async run<T>(input: Omit<EmergencyAuditInput, 'outcome' | 'errorMessage'>, action: () => Promise<T>): Promise<T> {
    let result: T;
    try {
      result = await action();
    } catch (err) {
      await this.record({ ...input, outcome: 'failure', errorMessage: err instanceof Error ? err.message : 'failed' });
      throw err;
    }
    await this.record({ ...input, outcome: 'success' });
    return result;
  }

  private async notifyOrgAdmins(
    organizationId: string,
    action: string,
    auditId: string,
  ): Promise<void> {
    const admins = await this.users.find({
      where: { role: 'admin', organizationId },
    });
    for (const admin of admins) {
      try {
        await this.mail.send({
          to: admin.email,
          subject: 'Kandela emergency intervention notice',
          ...renderMail(this.config, {
            preview: 'A platform administrator made a change that may affect your organisation.',
            heading: 'Emergency intervention notice',
            greeting: `Hello ${admin.name},`,
            paragraphs: [
              'The Kandela team performed an emergency intervention that may affect your organisation.',
            ],
            details: [
              { label: 'Action', value: action },
              { label: 'Reference', value: auditId },
            ],
            notes: ['No clinical session details are included. Contact Kandela support if you need a review.'],
          }),
        });
      } catch {
        // Notification failure must not roll back the audited action.
      }
    }
  }
}
