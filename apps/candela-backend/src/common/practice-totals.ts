import { ALL_MODULE_IDS, type GameTotals, type PracticeDayTotals, type PracticeTimes, type PracticeWeek, type WeekComparison } from '@candela/shared';
import type { DataSource } from 'typeorm';

/**
 * Practice totals for a group of patients, such as one doctor's. `null` means every patient of Kandela.
 * The caller decides who is in the group, and so who may be counted.
 */
export type PatientGroup = string[] | null;

const inGroup = (column: string) => `($1::uuid[] IS NULL OR ${column} = ANY($1::uuid[]))`;

/** The last 7 days next to the 7 days before. */
export async function comparedWeeks(
  db: DataSource,
  group: PatientGroup,
): Promise<{ sessions: WeekComparison; patients: WeekComparison }> {
  const [row] = await db.query(
    `SELECT COUNT(*) FILTER (WHERE this_week)::int AS sessions, COUNT(*) FILTER (WHERE NOT this_week)::int AS sessions_before,
       COUNT(DISTINCT patient_id) FILTER (WHERE this_week)::int AS patients,
       COUNT(DISTINCT patient_id) FILTER (WHERE NOT this_week)::int AS patients_before
     FROM (
       SELECT patient_id, recorded_at > now() - interval '7 days' AS this_week FROM game_sessions
       WHERE recorded_at > now() - interval '14 days' AND ${inGroup('patient_id')}
     ) recent`,
    [group],
  );
  return {
    sessions: { now: row.sessions, before: row.sessions_before },
    patients: { now: row.patients, before: row.patients_before },
  };
}

/** Every game. Practice covers the last 30 days; `prescribedTo` is the plans in use now. */
export async function gameTotals(db: DataSource, group: PatientGroup): Promise<GameTotals[]> {
  const [played, prescribed]: [
    Array<{ game_id: string; sessions: number; patients: number; prescribed_played: number }>,
    Array<{ module_id: string; patients: number }>,
  ] = await Promise.all([
    db.query(
      `SELECT s.game_id, COUNT(*)::int AS sessions, COUNT(DISTINCT s.patient_id)::int AS patients,
         COUNT(DISTINCT s.patient_id) FILTER (WHERE EXISTS (
           SELECT 1 FROM prescriptions rx WHERE rx.patient_id = s.patient_id AND rx.module_id = s.game_id
         ))::int AS prescribed_played
       FROM game_sessions s WHERE s.recorded_at > now() - interval '30 days' AND ${inGroup('s.patient_id')} GROUP BY s.game_id`,
      [group],
    ),
    db.query(
      `SELECT module_id, COUNT(DISTINCT patient_id)::int AS patients FROM prescriptions
       WHERE ${inGroup('patient_id')} GROUP BY module_id`,
      [group],
    ),
  ]);
  return ALL_MODULE_IDS.map((gameId) => {
    const practice = played.find((row) => row.game_id === gameId);
    return {
      gameId,
      sessions: practice?.sessions ?? 0,
      patients: practice?.patients ?? 0,
      prescribedTo: prescribed.find((row) => row.module_id === gameId)?.patients ?? 0,
      prescribedPlayed: practice?.prescribed_played ?? 0,
    };
  });
}

/** Sessions of the last 30 days by weekday and by part of the day. */
export async function practiceTimes(db: DataSource, group: PatientGroup, timeZone: string): Promise<PracticeTimes> {
  const rows: Array<{ weekday: number; part: number; sessions: number }> = await db.query(
    `SELECT weekday, CASE WHEN hour BETWEEN 5 AND 11 THEN 0 WHEN hour BETWEEN 12 AND 16 THEN 1
        WHEN hour BETWEEN 17 AND 20 THEN 2 ELSE 3 END AS part, COUNT(*)::int AS sessions
     FROM (
       SELECT EXTRACT(ISODOW FROM recorded_at AT TIME ZONE $2)::int AS weekday,
         EXTRACT(HOUR FROM recorded_at AT TIME ZONE $2)::int AS hour
       FROM game_sessions WHERE recorded_at > now() - interval '30 days' AND ${inGroup('patient_id')}
     ) sessions GROUP BY 1, 2`,
    [group, timeZone],
  );
  const weekdays = Array.from({ length: 7 }, () => 0);
  const dayParts = Array.from({ length: 4 }, () => 0);
  for (const row of rows) {
    weekdays[row.weekday - 1] += row.sessions;
    dayParts[row.part] += row.sessions;
  }
  return { weekdays, dayParts };
}

/** The last 30 days, oldest first. */
export function practiceDays(db: DataSource, group: PatientGroup, timeZone: string): Promise<PracticeDayTotals[]> {
  return db.query(
    `SELECT d.day::date::text AS day, COALESCE(s.sessions, 0) AS sessions, COALESCE(s.patients, 0) AS patients
     FROM generate_series((now() AT TIME ZONE $2)::date - 29, (now() AT TIME ZONE $2)::date, interval '1 day') AS d(day)
     LEFT JOIN (
       SELECT (recorded_at AT TIME ZONE $2)::date AS day, COUNT(*)::int AS sessions, COUNT(DISTINCT patient_id)::int AS patients
       FROM game_sessions WHERE recorded_at > now() - interval '32 days' AND ${inGroup('patient_id')} GROUP BY 1
     ) s ON s.day = d.day::date
     ORDER BY d.day`,
    [group, timeZone],
  );
}

/** The last 8 weeks from Monday, oldest first. The last one is not over yet. */
export function practiceWeeks(db: DataSource, group: PatientGroup, timeZone: string): Promise<PracticeWeek[]> {
  return db.query(
    `SELECT w.week::date::text AS "weekStart", COALESCE(practice.patients, 0) AS practised, COALESCE(opened.patients, 0) AS joined
     FROM generate_series(
       date_trunc('week', now() AT TIME ZONE $2) - interval '7 weeks', date_trunc('week', now() AT TIME ZONE $2), interval '1 week'
     ) AS w(week)
     LEFT JOIN (
       SELECT date_trunc('week', recorded_at AT TIME ZONE $2) AS week, COUNT(DISTINCT patient_id)::int AS patients
       FROM game_sessions WHERE recorded_at > now() - interval '9 weeks' AND ${inGroup('patient_id')} GROUP BY 1
     ) practice ON practice.week = w.week
     LEFT JOIN (
       SELECT date_trunc('week', account_activated_at AT TIME ZONE $2) AS week, COUNT(*)::int AS patients
       FROM patients WHERE account_activated_at > now() - interval '9 weeks' AND ${inGroup('user_id')} GROUP BY 1
     ) opened ON opened.week = w.week
     ORDER BY w.week`,
    [group, timeZone],
  );
}
