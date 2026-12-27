import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  CORRECTED_SCORING,
  PRACTICE_DAYS,
  PRACTICE_SESSIONS_SHOWN,
  type AccuracyDrop,
  type CaseloadSession,
  type DoctorCaseload,
  type DoctorInsights,
  type PracticeDays,
  type RecentPractice,
} from '@candela/shared';
import { DataSource } from 'typeorm';
import { comparedWeeks, gameTotals, practiceDays, practiceTimes, practiceWeeks } from '../common/practice-totals';
import { readTimeZone } from '../common/time-zone';

/** The patients of doctor $1, only where the doctor still works at the patient's hospital. */
const MINE = `mine AS (
  SELECT p.*, o.name AS organization_name FROM patients p
  JOIN organizations o ON o.id = p.organization_id
  WHERE p.doctor_id = $1 AND EXISTS (
    SELECT 1 FROM doctor_organization_memberships m
    WHERE m.doctor_id = $1 AND m.organization_id = p.organization_id AND m.membership_status = 'active'
  )
)`;

/** Fewer sessions than this say little about accuracy. */
const ACCURACY_FROM_SESSIONS = 3;
const ACCURACY_DROP_POINTS = 15;
/** Midnight at the start of the period, in time zone $2, for $3 days with today included. */
const PERIOD_START = `(((now() AT TIME ZONE $2)::date - ($3::int - 1))::timestamp AT TIME ZONE $2)`;

function practicePeriod(rawDays?: string, rawTimeZone?: string): { days: PracticeDays; timeZone: string } {
  const days = PRACTICE_DAYS.find((period) => String(period) === rawDays);
  if (!days) throw new BadRequestException(`Choose a period of ${PRACTICE_DAYS.join(', ')} days`);
  return { days, timeZone: readTimeZone(rawTimeZone) };
}

interface PatientRow {
  id: string;
  name: string;
  email: string;
  organization_name: string;
  account_activated_at: Date | null;
  created_at: Date;
  trial_started_at: Date | null;
  invitation_expires_at: Date | null;
  games: string[];
  games_per_day: number | null;
  plan_changed_at: Date | null;
  last_practice_at: Date | null;
  last_7: number;
  previous_7: number;
  plan_games_played: number;
  accuracy_drop: AccuracyDrop | null;
  hospital_results: number;
  last_hospital_result_on: string | null;
}

@Injectable()
export class DoctorCaseloadService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async caseload(doctorId: string, rawTimeZone?: string): Promise<DoctorCaseload> {
    const timeZone = readTimeZone(rawTimeZone);
    const patients = await this.patients(doctorId);
    return { patients, days: await practiceDays(this.db, patients.map(({ id }) => id), timeZone) };
  }

  async insights(doctorId: string, rawTimeZone?: string): Promise<DoctorInsights> {
    const timeZone = readTimeZone(rawTimeZone);
    const patients = await this.patients(doctorId);
    const mine = patients.map(({ id }) => id);
    const [compared, days, weeks, games, times] = await Promise.all([
      comparedWeeks(this.db, mine),
      practiceDays(this.db, mine, timeZone),
      practiceWeeks(this.db, mine, timeZone),
      gameTotals(this.db, mine),
      practiceTimes(this.db, mine, timeZone),
    ]);
    return { patients, days, weeks, games, ...times, sessions: compared.sessions, practising: compared.patients };
  }

  private async patients(doctorId: string): Promise<DoctorCaseload['patients']> {
    const rows: PatientRow[] = await this.db.query(
      `WITH ${MINE}, practice AS (
         SELECT s.patient_id, MAX(s.recorded_at) AS last_practice_at,
           COUNT(*) FILTER (WHERE s.recorded_at > now() - interval '7 days')::int AS last_7,
           COUNT(*) FILTER (WHERE s.recorded_at <= now() - interval '7 days' AND s.recorded_at > now() - interval '14 days')::int AS previous_7,
           COUNT(DISTINCT s.game_id) FILTER (WHERE s.recorded_at > now() - interval '7 days' AND EXISTS (
             SELECT 1 FROM prescriptions rx WHERE rx.patient_id = s.patient_id AND rx.module_id = s.game_id
           ))::int AS plan_games_played
         FROM game_sessions s JOIN mine ON mine.user_id = s.patient_id GROUP BY s.patient_id
       ), compared AS (
         SELECT s.patient_id, s.game_id, s.level_id,
           AVG(s.accuracy) FILTER (WHERE s.recorded_at > now() - interval '14 days') AS now,
           AVG(s.accuracy) FILTER (WHERE s.recorded_at <= now() - interval '14 days') AS before
         FROM game_sessions s JOIN mine ON mine.user_id = s.patient_id
         WHERE s.recorded_at > now() - interval '28 days'
           -- Scores from before a game's scoring was corrected would look like a drop.
           AND s.metrics_version >= COALESCE(($4::jsonb ->> s.game_id)::int, 1)
         GROUP BY s.patient_id, s.game_id, s.level_id
         HAVING COUNT(*) FILTER (WHERE s.recorded_at > now() - interval '14 days') >= $2
           AND COUNT(*) FILTER (WHERE s.recorded_at <= now() - interval '14 days') >= $2
       ), largest_drop AS (
         SELECT DISTINCT ON (patient_id) patient_id, jsonb_build_object(
           'gameId', game_id, 'levelId', level_id, 'now', ROUND(now::numeric), 'before', ROUND(before::numeric)
         ) AS accuracy_drop
         FROM compared WHERE before - now >= $3 ORDER BY patient_id, before - now DESC
       ), results AS (
         SELECT e.patient_id, COUNT(*)::int AS hospital_results, MAX(e.tested_on)::text AS last_hospital_result_on
         FROM record_entries e
         JOIN mine ON mine.user_id = e.patient_id AND mine.organization_id = e.organization_id
         JOIN record_sheets sheet ON sheet.id = e.sheet_id AND (sheet.owner_doctor_id IS NULL OR sheet.owner_doctor_id = $1)
         WHERE e.removed_at IS NULL GROUP BY e.patient_id
       )
       SELECT u.id, u.name, u.email, u.created_at, mine.organization_name, mine.account_activated_at,
         mine.trial_started_at, mine.games_per_day,
         (SELECT MAX(t.expires_at) FROM password_reset_tokens t
           WHERE t.user_id = u.id AND t.purpose = 'patient_invitation' AND t.used_at IS NULL) AS invitation_expires_at,
         ARRAY(SELECT rx.module_id::text FROM prescriptions rx WHERE rx.patient_id = u.id ORDER BY rx.module_id) AS games,
         (SELECT MAX(r.effective_from) FROM prescription_revisions r WHERE r.patient_id = u.id) AS plan_changed_at,
         practice.last_practice_at, COALESCE(practice.last_7, 0) AS last_7, COALESCE(practice.previous_7, 0) AS previous_7,
         COALESCE(practice.plan_games_played, 0) AS plan_games_played, largest_drop.accuracy_drop,
         COALESCE(results.hospital_results, 0) AS hospital_results, results.last_hospital_result_on
       FROM mine JOIN users u ON u.id = mine.user_id
       LEFT JOIN practice ON practice.patient_id = u.id
       LEFT JOIN largest_drop ON largest_drop.patient_id = u.id
       LEFT JOIN results ON results.patient_id = u.id
       ORDER BY u.name, u.id`,
      [doctorId, ACCURACY_FROM_SESSIONS, ACCURACY_DROP_POINTS, JSON.stringify(CORRECTED_SCORING)],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      organizationName: row.organization_name,
      accountActivated: row.account_activated_at != null,
      createdAt: row.created_at.toISOString(),
      trialStartedAt: row.trial_started_at?.toISOString() ?? null,
      invitationExpiresAt: row.invitation_expires_at?.toISOString() ?? null,
      prescribedGameIds: row.games,
      gamesPerDay: row.games_per_day,
      planChangedAt: row.plan_changed_at?.toISOString() ?? null,
      lastPracticeAt: row.last_practice_at?.toISOString() ?? null,
      sessionsLast7Days: row.last_7,
      sessionsPrevious7Days: row.previous_7,
      planGamesPlayedLast7Days: row.plan_games_played,
      accuracyDrop: row.accuracy_drop,
      hospitalResults: row.hospital_results,
      lastHospitalResultOn: row.last_hospital_result_on,
    }));
  }

  /** One row for each patient who practised in the last `days` days, today included. */
  async recentPractice(doctorId: string, rawDays?: string, rawTimeZone?: string): Promise<RecentPractice> {
    const { days, timeZone } = practicePeriod(rawDays, rawTimeZone);
    const [patients, [{ without }]]: [
      Array<{
        id: string;
        name: string;
        organization_name: string;
        last_practice_at: Date;
        sessions: number;
        days_practised: number;
        games: string[];
      }>,
      [{ without: number }],
    ] = await Promise.all([
      this.db.query(
        `WITH ${MINE}
         SELECT u.id, u.name, mine.organization_name, MAX(s.recorded_at) AS last_practice_at, COUNT(*)::int AS sessions,
           COUNT(DISTINCT (s.recorded_at AT TIME ZONE $2)::date)::int AS days_practised,
           ARRAY_AGG(DISTINCT s.game_id::text) AS games
         FROM mine JOIN users u ON u.id = mine.user_id
         JOIN game_sessions s ON s.patient_id = mine.user_id AND s.recorded_at >= ${PERIOD_START}
         GROUP BY u.id, u.name, mine.organization_name
         ORDER BY last_practice_at DESC, u.id`,
        [doctorId, timeZone, days],
      ),
      this.db.query(
        `WITH ${MINE}
         SELECT COUNT(*)::int AS without FROM mine
         WHERE mine.account_activated_at IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM game_sessions s WHERE s.patient_id = mine.user_id AND s.recorded_at >= ${PERIOD_START}
         )`,
        [doctorId, timeZone, days],
      ),
    ]);
    return {
      patients: patients.map((row) => ({
        id: row.id,
        name: row.name,
        organizationName: row.organization_name,
        lastPracticeAt: row.last_practice_at.toISOString(),
        sessions: row.sessions,
        daysPractised: row.days_practised,
        gameIds: row.games,
      })),
      withoutPractice: without,
    };
  }

  /**
   * One patient's newest sessions in the same period. Empty for a patient who is not the doctor's.
   * Scores are left out: they are on the patient's page, where opening them is recorded.
   */
  async patientPractice(
    doctorId: string,
    patientId: string,
    rawDays?: string,
    rawTimeZone?: string,
  ): Promise<CaseloadSession[]> {
    const { days, timeZone } = practicePeriod(rawDays, rawTimeZone);
    const rows: Array<{
      id: string;
      game_id: string;
      level_id: string | null;
      recorded_at: Date;
      duration_sec: number;
    }> = await this.db.query(
      `WITH ${MINE}
       SELECT s.id, s.game_id, s.level_id, s.recorded_at, s.duration_sec
       FROM game_sessions s JOIN mine ON mine.user_id = s.patient_id
       WHERE s.patient_id = $4 AND s.recorded_at >= ${PERIOD_START}
       ORDER BY s.recorded_at DESC, s.id LIMIT $5`,
      [doctorId, timeZone, days, patientId, PRACTICE_SESSIONS_SHOWN],
    );
    return rows.map((row) => ({
      id: row.id,
      gameId: row.game_id,
      levelId: row.level_id,
      recordedAt: row.recorded_at.toISOString(),
      durationSec: row.duration_sec,
    }));
  }
}
