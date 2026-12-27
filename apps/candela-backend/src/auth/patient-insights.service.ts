import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  INSIGHT_DAYS,
  buildGameAnalytics,
  buildPatientInsights,
  isTherapyModuleId,
  resolveStrictLocalPeriod,
  type GameAnalytics,
  type GameSessionRow,
  type InsightDays,
  type InsightPlanItem,
  type PatientInsights,
} from '@candela/shared';
import { DataSource } from 'typeorm';
import { readTimeZone } from '../common/time-zone';
import { MembershipsService } from '../memberships/memberships.service';

const SESSION_CAP = 2000;
const DAY_MS = 86_400_000;

/** The lists of single answers are large and not needed for averages. */
const SESSION_COLUMNS = `id, session_number AS "sessionNumber", game_id AS "gameId", level_id AS "levelId", recorded_at AS "recordedAt",
  duration_sec AS "durationSec", correct, wrong_taps AS "wrongTaps", misses, timeouts, accuracy, avg_reaction_sec AS "avgReactionSec",
  reaction_ms AS "reactionMs", stimuli_count AS "stimuliCount", game_name AS "gameName", device_tier AS "deviceTier",
  contrast_percent AS "contrastPercent", metrics_version AS "metricsVersion", detail - 'trials' - 'rounds' - 'sets' AS detail`;

type SavedRow = Omit<GameSessionRow, 'recordedAt'> & { recordedAt: Date };
const toSession = (row: SavedRow): GameSessionRow => ({ ...row, recordedAt: row.recordedAt.toISOString() });

export interface GameAnalyticsQuery {
  game?: string;
  from?: string;
  to?: string;
  timeZone?: string;
}

function readPeriod(query: GameAnalyticsQuery) {
  const timeZone = readTimeZone(query.timeZone);
  try {
    return resolveStrictLocalPeriod({ from: query.from, to: query.to, timeZone });
  } catch {
    throw new BadRequestException('Choose a valid period');
  }
}

/** One patient's practice for their own doctor: habits, plan and progress in each game. */
@Injectable()
export class PatientInsightsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
  ) {}

  /** Null when the patient is not one of this doctor's. */
  async forDoctor(doctorId: string, patientId: string, rawDays?: string, rawTimeZone?: string): Promise<PatientInsights | null> {
    const days = Number(rawDays ?? 30) as InsightDays;
    if (!INSIGHT_DAYS.includes(days)) throw new BadRequestException(`Choose a period of ${INSIGHT_DAYS.join(', ')} days`);
    const timeZone = readTimeZone(rawTimeZone);
    if (!(await this.memberships.doctorCanAccessPatient(doctorId, patientId))) return null;

    const [sessions, played, plan, changes, account] = (await Promise.all([
      // Two extra days cover every time zone.
      this.db.query(
        `SELECT ${SESSION_COLUMNS}
         FROM game_sessions
         WHERE patient_id = $1 AND recorded_at > now() - make_interval(days => $2)
         ORDER BY recorded_at DESC LIMIT ${SESSION_CAP + 1}`,
        [patientId, days * 2 + 2],
      ),
      this.db.query(
        `SELECT game_id, MIN(recorded_at) AS first_at, MAX(recorded_at) AS last_at FROM game_sessions WHERE patient_id = $1 GROUP BY game_id`,
        [patientId],
      ),
      this.db.query(`SELECT module_id AS "moduleId", levels FROM prescriptions WHERE patient_id = $1 ORDER BY module_id`, [patientId]),
      this.db.query(`SELECT effective_from FROM prescription_revisions WHERE patient_id = $1 ORDER BY effective_from`, [patientId]),
      this.db.query(
        `SELECT COALESCE(p.account_activated_at, u.created_at) AS since FROM patients p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1`,
        [patientId],
      ),
    ])) as [
      SavedRow[],
      Array<{ game_id: string; first_at: Date; last_at: Date }>,
      InsightPlanItem[],
      Array<{ effective_from: Date }>,
      Array<{ since: Date }>,
    ];
    if (account.length === 0) return null;
    const first = played.map((row) => row.first_at.toISOString()).sort()[0] ?? null;
    const [started, ...changed] = changes.map((row) => row.effective_from.toISOString());

    return buildPatientInsights({
      sessions: sessions.slice(0, SESSION_CAP).map(toSession),
      truncated: sessions.length > SESSION_CAP,
      days,
      timeZone,
      since: account[0].since.toISOString(),
      firstPracticeAt: first,
      lastPlayedAt: Object.fromEntries(played.map((row) => [row.game_id, row.last_at.toISOString()])),
      plan,
      planStartedAt: started ?? null,
      planChanges: changed,
    });
  }

  /** One game, level by level. Without a game, the one played last. Null when the patient is not one of this doctor's. */
  async forGame(doctorId: string, patientId: string, query: GameAnalyticsQuery): Promise<GameAnalytics | null> {
    const period = readPeriod(query);
    if (query.game && !isTherapyModuleId(query.game)) throw new BadRequestException('Unknown game');
    if (!(await this.memberships.doctorCanAccessPatient(doctorId, patientId))) return null;

    const [start, end] = [new Date(period.startInclusive), new Date(period.endExclusive)];
    const played: Array<{ game_id: string; sessions: number; last_at: Date }> = await this.db.query(
      `SELECT game_id, COUNT(*) FILTER (WHERE recorded_at >= $2 AND recorded_at < $3)::int AS sessions, MAX(recorded_at) AS last_at
       FROM game_sessions WHERE patient_id = $1 GROUP BY game_id ORDER BY MAX(recorded_at) DESC`,
      [patientId, start, end],
    );
    const gameId = query.game ?? (played.find((row) => row.sessions > 0) ?? played[0])?.game_id ?? null;
    // One extra day covers a change of the clocks.
    const since = new Date(start.getTime() - (end.getTime() - start.getTime()) - DAY_MS);
    const [sessions, plan]: [SavedRow[], InsightPlanItem[]] = await Promise.all([
      this.db.query(
        `SELECT ${SESSION_COLUMNS} FROM game_sessions
         WHERE patient_id = $1 AND game_id = $2 AND recorded_at >= $3 AND recorded_at < $4
         ORDER BY recorded_at DESC LIMIT ${SESSION_CAP + 1}`,
        [patientId, gameId, since, end],
      ),
      this.db.query(`SELECT module_id AS "moduleId", levels FROM prescriptions WHERE patient_id = $1`, [patientId]),
    ]);
    return buildGameAnalytics({
      games: played.map((row) => ({ gameId: row.game_id, sessions: row.sessions, lastPlayedAt: row.last_at.toISOString() })),
      gameId,
      sessions: sessions.slice(0, SESSION_CAP).map(toSession),
      truncated: sessions.length > SESSION_CAP,
      from: period.from,
      to: period.to,
      timeZone: period.timeZone,
      plan,
    });
  }
}
