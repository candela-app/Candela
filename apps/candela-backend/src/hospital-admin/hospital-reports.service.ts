import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  PRACTICE_REGULARITY,
  PRACTICE_STATUSES,
  calendarDayKey,
  practiceStatus,
  type HospitalInsights,
  type HospitalInvitation,
  type HospitalLogPage,
  type HospitalPatientActivity,
  type HospitalReportMonth,
} from '@candela/shared';
import { DataSource } from 'typeorm';
import { practiceDays, practiceTimes, practiceWeeks } from '../common/practice-totals';
import { readTimeZone } from '../common/time-zone';

const LOG_PAGE_SIZE = 50;
const REPORT_MONTHS = 12;

/** What a hospital's administrators can read about their own hospital. Results are never included. */
@Injectable()
export class HospitalReportsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Doctors and patients who have not opened their account yet, newest first. */
  async invitations(organizationId: string): Promise<HospitalInvitation[]> {
    const rows: Array<{
      id: string;
      kind: 'doctor' | 'patient';
      name: string;
      email: string;
      doctor_name: string | null;
      created_at: Date;
      expires_at: Date | null;
    }> = await this.db.query(
      `SELECT waiting.*, (
         SELECT MAX(t.expires_at) FROM password_reset_tokens t
         WHERE t.user_id = waiting.id AND t.purpose = waiting.kind || '_invitation' AND t.used_at IS NULL
       ) AS expires_at
       FROM (
         SELECT u.id, 'doctor' AS kind, u.name, u.email, NULL AS doctor_name, u.created_at
         FROM users u
         WHERE u.role = 'doctor' AND u.password_hash IS NULL AND u.google_id IS NULL AND EXISTS (
           SELECT 1 FROM doctor_organization_memberships m
           WHERE m.doctor_id = u.id AND m.organization_id = $1 AND m.membership_status = 'active'
         )
         UNION ALL
         SELECT u.id, 'patient', u.name, u.email, doctor.name, u.created_at
         FROM patients p JOIN users u ON u.id = p.user_id LEFT JOIN users doctor ON doctor.id = p.doctor_id
         WHERE p.organization_id = $1 AND p.account_activated_at IS NULL
       ) waiting
       ORDER BY waiting.created_at DESC, waiting.id`,
      [organizationId],
    );
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      name: row.name,
      email: row.email,
      doctorName: row.doctor_name,
      createdAt: row.created_at.toISOString(),
      expiresAt: row.expires_at?.toISOString() ?? null,
    }));
  }

  /** Days only: neither the time of day, the games nor the results. */
  async patientActivity(organizationId: string, rawTimeZone?: string): Promise<HospitalPatientActivity[]> {
    const rows: Array<{
      id: string;
      name: string;
      doctor_id: string | null;
      doctor_name: string | null;
      activated: boolean;
      last_practice_on: string | null;
      days_practised: number;
    }> = await this.db.query(
      `SELECT u.id, u.name, p.doctor_id, doctor.name AS doctor_name, p.account_activated_at IS NOT NULL AS activated,
         practice.last_practice_on, COALESCE(practice.days_practised, 0) AS days_practised
       FROM patients p JOIN users u ON u.id = p.user_id LEFT JOIN users doctor ON doctor.id = p.doctor_id
       LEFT JOIN LATERAL (
         SELECT MAX((s.recorded_at AT TIME ZONE $2)::date)::text AS last_practice_on,
           (COUNT(DISTINCT (s.recorded_at AT TIME ZONE $2)::date)
             FILTER (WHERE (s.recorded_at AT TIME ZONE $2)::date > (now() AT TIME ZONE $2)::date - 30))::int AS days_practised
         FROM game_sessions s WHERE s.patient_id = p.user_id
       ) practice ON true
       WHERE p.organization_id = $1
       ORDER BY u.name, u.id`,
      [organizationId, readTimeZone(rawTimeZone)],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      doctorId: row.doctor_id,
      doctorName: row.doctor_name,
      accountActivated: row.activated,
      lastPracticeOn: row.last_practice_on,
      daysPractisedLast30: row.days_practised,
    }));
  }

  async insights(organizationId: string, rawTimeZone?: string): Promise<HospitalInsights> {
    const timeZone = readTimeZone(rawTimeZone);
    const [patients, doctors]: [HospitalPatientActivity[], Array<{ id: string; name: string }>] = await Promise.all([
      this.patientActivity(organizationId, timeZone),
      this.db.query(
        `SELECT u.id, u.name FROM users u WHERE EXISTS (
           SELECT 1 FROM doctor_organization_memberships m
           WHERE m.doctor_id = u.id AND m.organization_id = $1 AND m.membership_status <> 'ended'
         )`,
        [organizationId],
      ),
    ]);
    const mine = patients.map(({ id }) => id);
    const [before, days, weeks, { weekdays }] = await Promise.all([
      this.practisedWeekBefore(mine, timeZone),
      practiceDays(this.db, mine, timeZone),
      practiceWeeks(this.db, mine, timeZone),
      practiceTimes(this.db, mine, timeZone),
    ]);
    const today = calendarDayKey(new Date().toISOString(), timeZone);
    const practising = patients.filter((patient) => practiceStatus(patient, today) === PRACTICE_STATUSES[0]);
    const regular = (days: number) => PRACTICE_REGULARITY.findIndex(({ upTo }) => days <= upTo);
    return {
      patients: patients.length,
      practising: { now: practising.length, before },
      statuses: PRACTICE_STATUSES.map((status) => patients.filter((patient) => practiceStatus(patient, today) === status).length),
      regularity: PRACTICE_REGULARITY.map((_, index) =>
        patients.filter((patient) => patient.accountActivated && regular(patient.daysPractisedLast30) === index).length,
      ),
      doctors: doctors
        .map(({ id, name }) => ({
          id,
          name,
          patients: patients.filter((patient) => patient.doctorId === id).length,
          practising: practising.filter((patient) => patient.doctorId === id).length,
        }))
        .sort((a, b) => b.patients - a.patients || a.name.localeCompare(b.name)),
      withoutDoctor: patients.filter((patient) => !patient.doctorId).length,
      days,
      weeks,
      weekdays,
    };
  }

  /** Whole days, like `practiceStatus`, so the two weeks can be compared. */
  private async practisedWeekBefore(patientIds: string[], timeZone: string): Promise<number> {
    const [{ patients }] = await this.db.query(
      `SELECT COUNT(DISTINCT patient_id)::int AS patients FROM game_sessions
       WHERE patient_id = ANY($1::uuid[]) AND (recorded_at AT TIME ZONE $2)::date
         BETWEEN (now() AT TIME ZONE $2)::date - 13 AND (now() AT TIME ZONE $2)::date - 7`,
      [patientIds, timeZone],
    );
    return patients;
  }

  /** The last 12 months, newest first. Counts the patients the hospital has now. */
  async monthlyReport(organizationId: string, rawTimeZone?: string): Promise<HospitalReportMonth[]> {
    return this.db.query(
      `WITH mine AS (
         SELECT p.user_id, date_trunc('month', u.created_at AT TIME ZONE $2) AS added
         FROM patients p JOIN users u ON u.id = p.user_id WHERE p.organization_id = $1
       ), practice AS (
         SELECT date_trunc('month', s.recorded_at AT TIME ZONE $2) AS month, COUNT(*)::int AS sessions,
           COUNT(DISTINCT s.patient_id)::int AS patients,
           COUNT(DISTINCT (s.patient_id, (s.recorded_at AT TIME ZONE $2)::date))::int AS days
         FROM game_sessions s JOIN mine ON mine.user_id = s.patient_id GROUP BY 1
       )
       SELECT m.month::date::text AS month,
         (SELECT COUNT(*)::int FROM mine WHERE mine.added = m.month) AS "newPatients",
         COALESCE(practice.patients, 0) AS "patientsPractised", COALESCE(practice.sessions, 0) AS sessions,
         COALESCE(practice.days, 0) AS "practiceDays"
       FROM generate_series(
         date_trunc('month', now() AT TIME ZONE $2) - interval '${REPORT_MONTHS - 1} months',
         date_trunc('month', now() AT TIME ZONE $2), interval '1 month'
       ) AS m(month)
       LEFT JOIN practice ON practice.month = m.month
       ORDER BY m.month DESC`,
      [organizationId, readTimeZone(rawTimeZone)],
    );
  }

  /** Changes to the hospital's people, newest first. `before` is the `nextBefore` of the previous page. */
  async activityLog(organizationId: string, before?: string): Promise<HospitalLogPage> {
    const rows: Array<{
      id: string;
      action: string;
      actor_name: string | null;
      by_kandela: boolean | null;
      subject_name: string | null;
      doctor_name: string | null;
      reason: string | null;
      created_at: Date;
      cursor: string;
    }> = await this.db.query(
      `SELECT entry.*, entry.created_at::text AS cursor, actor.name AS actor_name, actor.role IN ('super_admin', 'employee') AS by_kandela,
         subject.name AS subject_name, doctor.name AS doctor_name
       FROM (
         SELECT l.id, l.action, l.actor_id, COALESCE(m.doctor_id, l.target_entity_id) AS subject_id,
           NULL::uuid AS doctor_id, l.reason, l.created_at
         FROM organization_audit_logs l
         LEFT JOIN doctor_organization_memberships m ON l.target_entity_type = 'membership' AND m.id = l.target_entity_id
         WHERE l.organization_id = $1
         UNION ALL
         -- A patient or doctor accepted a DocID request.
         SELECT r.id, CASE WHEN r.source = 'self' THEN 'patient_linked' ELSE 'patient_moved' END, r.recipient_user_id,
           r.patient_id, r.to_doctor_id, NULL, r.resolved_at
         FROM docid_requests r
         WHERE r.target_organization_id = $1 AND r.status = 'accepted' AND r.resolved_at IS NOT NULL
       ) entry
       LEFT JOIN users actor ON actor.id = entry.actor_id
       LEFT JOIN users subject ON subject.id = entry.subject_id
       LEFT JOIN users doctor ON doctor.id = entry.doctor_id
       WHERE $2::timestamptz IS NULL OR entry.created_at < $2::timestamptz
       ORDER BY entry.created_at DESC, entry.id LIMIT ${LOG_PAGE_SIZE + 1}`,
      [organizationId, before ?? null],
    );
    const page = rows.slice(0, LOG_PAGE_SIZE);
    return {
      entries: page.map((row) => ({
        id: row.id,
        action: row.action,
        actorName: row.by_kandela ? null : row.actor_name,
        byKandela: Boolean(row.by_kandela),
        subjectName: row.subject_name,
        doctorName: row.doctor_name,
        reason: row.reason,
        createdAt: row.created_at.toISOString(),
      })),
      nextBefore: rows.length > LOG_PAGE_SIZE ? page[page.length - 1].cursor : null,
    };
  }
}
