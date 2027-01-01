import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  CARE_REASONS,
  careReason,
  type CareReason,
  type PlatformInsights,
} from '@candela/shared';
import { DataSource } from 'typeorm';
import { comparedWeeks, gameTotals, practiceTimes } from '../common/practice-totals';
import { readTimeZone } from '../common/time-zone';
import { PlatformPatientsService } from './platform-patients.service';

const PLACES_SHOWN = 10;
const AGE_GROUPS = ['Under 18', '18 to 39', '40 to 59', '60 and over', 'Not given'];

/** Where Kandela is doing well and where patients may be lost. Never split by hospital or doctor. */
@Injectable()
export class PlatformInsightsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(PlatformPatientsService) private readonly patients: PlatformPatientsService,
  ) {}

  async insights(rawTimeZone?: string): Promise<PlatformInsights> {
    const timeZone = readTimeZone(rawTimeZone);
    const [weeks, newPatients, care, games, places, ages, joined, times] = await Promise.all([
      comparedWeeks(this.db, null),
      this.newPatients(),
      this.care(),
      gameTotals(this.db, null),
      this.places(),
      this.ages(),
      this.joined(timeZone),
      practiceTimes(this.db, null, timeZone),
    ]);
    return { ...weeks, newPatients, care, games, ...places, ages, joined, ...times };
  }

  private async newPatients(): Promise<PlatformInsights['newPatients']> {
    const [row] = await this.db.query(`
      SELECT COUNT(*) FILTER (WHERE account_activated_at > now() - interval '7 days')::int AS now,
        COUNT(*) FILTER (WHERE account_activated_at <= now() - interval '7 days')::int AS before
      FROM patients WHERE account_activated_at > now() - interval '14 days'
    `);
    return row;
  }

  /** Uses the same rule as the call list, so a number here opens a list of the same length. */
  private async care(): Promise<Record<CareReason, number>> {
    const counts = Object.fromEntries(CARE_REASONS.map(({ value }) => [value, 0])) as Record<CareReason, number>;
    const now = new Date();
    for (const patient of await this.patients.list(false)) {
      const reason = careReason(patient, now);
      if (reason) counts[reason] += 1;
    }
    return counts;
  }

  /** People type their city, so capital letters and spaces are ignored. */
  private async places(): Promise<Pick<PlatformInsights, 'places' | 'otherPlaces' | 'placeNotGiven'>> {
    const rows: Array<{ name: string | null; patients: number; practising: number }> = await this.db.query(`
      SELECT initcap(NULLIF(lower(btrim(p.city)), '')) AS name, COUNT(*)::int AS patients,
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM game_sessions s WHERE s.patient_id = p.user_id AND s.recorded_at > now() - interval '30 days'
        ))::int AS practising
      FROM patients p WHERE p.account_activated_at IS NOT NULL
      GROUP BY 1 ORDER BY patients DESC, name
    `);
    const named = rows.flatMap(({ name, ...row }) => (name ? [{ name, ...row }] : []));
    return {
      places: named.slice(0, PLACES_SHOWN),
      otherPlaces: named.slice(PLACES_SHOWN).reduce((sum, row) => sum + row.patients, 0),
      placeNotGiven: rows.find((row) => !row.name)?.patients ?? 0,
    };
  }

  private async ages(): Promise<PlatformInsights['ages']> {
    const rows: Array<{ label: string; patients: number }> = await this.db.query(`
      SELECT CASE WHEN age IS NULL THEN 'Not given' WHEN age < 18 THEN 'Under 18' WHEN age < 40 THEN '18 to 39'
        WHEN age < 60 THEN '40 to 59' ELSE '60 and over' END AS label, COUNT(*)::int AS patients
      FROM (
        SELECT date_part('year', age(date_of_birth)) AS age FROM patients WHERE account_activated_at IS NOT NULL
      ) people GROUP BY 1
    `);
    return AGE_GROUPS.map((label) => ({ label, patients: rows.find((row) => row.label === label)?.patients ?? 0 }));
  }

  private async joined(timeZone: string): Promise<PlatformInsights['joined']> {
    const rows: Array<{ week_start: string; hospital: number; direct: number }> = await this.db.query(
      `SELECT w.week::date::text AS week_start,
         COUNT(p.user_id) FILTER (WHERE p.origin <> 'self_signup')::int AS hospital,
         COUNT(p.user_id) FILTER (WHERE p.origin = 'self_signup')::int AS direct
       FROM generate_series(
         date_trunc('week', now() AT TIME ZONE $1) - interval '7 weeks', date_trunc('week', now() AT TIME ZONE $1), interval '1 week'
       ) AS w(week)
       LEFT JOIN patients p ON date_trunc('week', p.account_activated_at AT TIME ZONE $1) = w.week
       GROUP BY w.week ORDER BY w.week`,
      [timeZone],
    );
    return rows.map((row) => ({ weekStart: row.week_start, hospital: row.hospital, direct: row.direct }));
  }
}
