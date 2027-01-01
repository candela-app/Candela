import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  PATIENT_TRIAL_DAYS,
  RETENTION_WEEKS,
  TRIAL_ENDING_SOON_DAYS,
  assertStrictIanaTimeZone,
  type AuditLogPage,
  type PatientTrialRow,
  type PlatformActivity,
  type PlatformSettings,
  type SuperAdminMetrics,
} from '@candela/shared';
import { DataSource } from 'typeorm';
import { AuthService } from '../auth/auth.service';
import { maySeeContact } from '../common/staff-access';
import type { User } from '../entities/user.entity';
import type { AuditLogQueryDto } from './super-admin.dto';

const AUDIT_PAGE_SIZE = 50;

/** What each filter covers, as `resource_type` values. */
export const AUDIT_KINDS = {
  hospitals: ['organization'],
  team: ['employee', 'staff_role'],
  accounts: ['doctor', 'patient', 'admin', 'super_admin'],
  lists: ['accounts', 'patients', 'trials', 'self_users'],
  games: ['game'],
  announcements: ['announcement'],
} as const;

interface AuditRow {
  id: string;
  actor_name: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  resource_name: string | null;
  outcome: 'success' | 'failure';
  reason: string | null;
  created_at: Date;
  cursor: string;
}

/** Totals for the whole platform. Nothing here is split by hospital or doctor. */
@Injectable()
export class PlatformReportsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  async metrics(): Promise<SuperAdminMetrics> {
    const [row] = await this.db.query(`
      SELECT (SELECT COUNT(*)::int FROM organizations) AS organizations,
        COUNT(*)::int AS patients,
        COUNT(*) FILTER (WHERE trial_ends_at IS NULL)::int AS not_started,
        COUNT(*) FILTER (WHERE trial_ends_at > now())::int AS active,
        COUNT(*) FILTER (WHERE trial_ends_at > now() AND trial_ends_at <= now() + interval '${TRIAL_ENDING_SOON_DAYS} days')::int AS ending_soon,
        COUNT(*) FILTER (WHERE trial_ends_at <= now())::int AS ended,
        COUNT(*) FILTER (WHERE trial_ends_at <= now() AND EXISTS (
          SELECT 1 FROM game_sessions s WHERE s.patient_id = p.user_id AND s.recorded_at > p.trial_ends_at
        ))::int AS practised_after_end
      FROM patients p
    `);
    return {
      totalOrganizations: row.organizations,
      totalPatients: row.patients,
      trials: {
        notStarted: row.not_started,
        active: row.active,
        endingSoon: row.ending_soon,
        ended: row.ended,
        practisedAfterEnd: row.practised_after_end,
      },
    };
  }

  async trials(actor: User): Promise<PatientTrialRow[]> {
    const rows: Array<{
      id: string;
      name: string;
      email: string;
      trial_started_at: Date;
      trial_ends_at: Date;
      last_practice_at: Date | null;
    }> = await this.db.query(`
      SELECT u.id, u.name, u.email, p.trial_started_at, p.trial_ends_at,
        (SELECT MAX(s.recorded_at) FROM game_sessions s WHERE s.patient_id = u.id) AS last_practice_at
      FROM patients p JOIN users u ON u.id = p.user_id
      WHERE p.trial_started_at IS NOT NULL AND p.trial_ends_at IS NOT NULL
      ORDER BY p.trial_ends_at DESC
    `);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: maySeeContact(actor) ? row.email : null,
      startedAt: row.trial_started_at.toISOString(),
      endsAt: row.trial_ends_at.toISOString(),
      lastPracticeAt: row.last_practice_at?.toISOString() ?? null,
    }));
  }

  async activity(rawTimeZone?: string): Promise<PlatformActivity> {
    let timeZone: string;
    try {
      timeZone = assertStrictIanaTimeZone(rawTimeZone);
    } catch {
      throw new BadRequestException('Unknown time zone');
    }
    const days: PlatformActivity['days'] = await this.db.query(
      `SELECT d.day::date::text AS day, COALESCE(s.sessions, 0) AS sessions, COALESCE(s.patients, 0) AS patients
       FROM generate_series((now() AT TIME ZONE $1)::date - 29, (now() AT TIME ZONE $1)::date, interval '1 day') AS d(day)
       LEFT JOIN (
         SELECT (recorded_at AT TIME ZONE $1)::date AS day, COUNT(*)::int AS sessions, COUNT(DISTINCT patient_id)::int AS patients
         FROM game_sessions WHERE recorded_at > now() - interval '32 days' GROUP BY 1
       ) s ON s.day = d.day::date
       ORDER BY d.day`,
      [timeZone],
    );
    const [groups] = await this.db.query(`
      SELECT COUNT(*) FILTER (WHERE last_at > now() - interval '7 days')::int AS last_7,
        COUNT(*) FILTER (WHERE last_at <= now() - interval '7 days' AND last_at > now() - interval '30 days')::int AS last_30,
        COUNT(*) FILTER (WHERE last_at <= now() - interval '30 days')::int AS longer,
        COUNT(*) FILTER (WHERE last_at IS NULL)::int AS never,
        (SELECT COUNT(*)::int FROM game_sessions WHERE recorded_at > now() - interval '7 days') AS sessions_7
      FROM (
        SELECT (SELECT MAX(recorded_at) FROM game_sessions s WHERE s.patient_id = p.user_id) AS last_at
        FROM patients p WHERE p.account_activated_at IS NOT NULL
      ) practice
    `);
    const returned = RETENTION_WEEKS.map(
      (week) => `CASE WHEN bool_and(now() >= start + interval '${week * 7} days') THEN
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM game_sessions s WHERE s.patient_id = cohort.user_id
            AND s.recorded_at >= start + interval '${(week - 1) * 7} days'
            AND s.recorded_at < start + interval '${week * 7} days'
        ))::int END AS week_${week}`,
    );
    const cohorts: Array<Record<string, number | null> & { week_start: string; patients: number }> = await this.db.query(
      `SELECT week_start::date::text AS week_start, COUNT(*)::int AS patients, ${returned.join(', ')}
       FROM (
         SELECT user_id, trial_started_at AS start, date_trunc('week', trial_started_at AT TIME ZONE $1) AS week_start
         FROM patients WHERE trial_started_at IS NOT NULL
       ) cohort
       WHERE week_start > (now() AT TIME ZONE $1) - interval '8 weeks'
       GROUP BY week_start ORDER BY week_start DESC`,
      [timeZone],
    );
    return {
      timeZone,
      days,
      groups: { last7Days: groups.last_7, last30Days: groups.last_30, longer: groups.longer, never: groups.never },
      sessionsLast7Days: groups.sessions_7,
      retention: cohorts.map((row) => ({
        weekStart: row.week_start,
        patients: row.patients,
        returned: RETENTION_WEEKS.map((week) => row[`week_${week}`]),
      })),
    };
  }

  /**
   * Super Admin actions, newest first. Hospital events are kept in another log that only
   * hospitals own, and the saved before/after details are left out: both show who belongs where.
   */
  async auditLogs(query: AuditLogQueryDto): Promise<AuditLogPage> {
    const rows: AuditRow[] = await this.db.query(
      `SELECT l.*, actor.name AS actor_name, l.created_at::text AS cursor,
         COALESCE(target.name, o.name, a.title, l.saved_name) AS resource_name
       FROM (
         SELECT * FROM (
           SELECT id, actor_user_id AS actor_id, action, resource_type, resource_id, outcome, reason, created_at,
             CASE resource_type WHEN 'announcement' THEN after_json->>'title' WHEN 'staff_role' THEN after_json->>'name' END AS saved_name
           FROM emergency_audit_logs
           UNION ALL
           SELECT id, actor_id, action, target_entity_type, target_entity_id::text, outcome, NULL, created_at, NULL
           FROM platform_audit_logs p
           -- The same deletion is normally in both tables.
           WHERE NOT EXISTS (
             SELECT 1 FROM emergency_audit_logs e
             WHERE e.action = 'delete_doctor' AND e.outcome = 'success' AND e.resource_id = p.target_entity_id::text
           )
         ) merged
         WHERE ($1::timestamptz IS NULL OR created_at < $1::timestamptz)
           AND ($2::text[] IS NULL OR resource_type = ANY($2::text[]))
         ORDER BY created_at DESC LIMIT ${AUDIT_PAGE_SIZE + 1}
       ) l
       LEFT JOIN users actor ON actor.id = l.actor_id
       LEFT JOIN users target ON target.id::text = l.resource_id
       LEFT JOIN organizations o ON o.id::text = l.resource_id
       LEFT JOIN announcements a ON a.id::text = l.resource_id
       ORDER BY l.created_at DESC`,
      [query.before ?? null, query.kind ? AUDIT_KINDS[query.kind] : null],
    );
    const page = rows.slice(0, AUDIT_PAGE_SIZE);
    return {
      entries: page.map((row) => ({
        id: row.id,
        actorName: row.actor_name,
        action: row.action,
        resourceType: row.resource_type,
        resourceId: row.resource_id,
        resourceName: row.resource_name,
        outcome: row.outcome,
        reason: row.reason,
        createdAt: row.created_at.toISOString(),
      })),
      nextBefore: rows.length > AUDIT_PAGE_SIZE ? page[page.length - 1].cursor : null,
    };
  }

  /** Says only whether each service is set up. Addresses and keys never leave the server. */
  settings(): PlatformSettings {
    const isSet = (...keys: string[]) => keys.every((key) => Boolean(this.config.get<string>(key)?.trim()));
    const transport = (this.config.get<string>('MAIL_TRANSPORT') || 'log').trim().toLowerCase();
    return {
      email: { on: transport === 'smtp' && isSet('SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'), senderSet: isSet('MAIL_FROM') },
      contactInbox: isSet('CONTACT_INBOX_EMAIL'),
      errorAlerts: isSet('ERROR_ALERT_EMAIL'),
      googleSignIn: ['WEB', 'ANDROID', 'IOS', 'EXPO'].some((client) => isSet(`GOOGLE_CLIENT_ID_${client}`)),
      photoStorage: isSet('SUPABASE_URL', 'SUPABASE_SECRET_KEY'),
      trialDays: PATIENT_TRIAL_DAYS,
      invitationHours: this.auth.invitationTtlHours(),
      passwordResetHours: this.auth.resetTtlHours(),
    };
  }
}
