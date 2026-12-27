import { buildGameSessionAnalytics, calendarDayKey, shiftUtcDateKey, type StoredGameSession } from './game-session';
import { isTherapyModuleId, GAME_CATALOG } from './game-registry';
import {
  latestStyle,
  levelProgress,
  sessionSettings,
  type InsightPlanItem,
  type InsightProgress,
  type InsightSession,
} from './patient-insights';
import { earlierScoringNote, isEarlierScoring } from './scoring-version';
import { analyticsMetricsForGame } from './session-analytics-copy';
import { AVERAGE_TIME_NOTICE, REBUILT_TIME_NOTICE, formatSessionReport } from './session-report';

export interface GameSessionRow extends InsightSession {
  sessionNumber: number;
}

export interface GameMeasure {
  id: string;
  label: string;
  unit: '%' | 's' | '';
  meaning: string;
  /** Null when neither is clearly better. */
  better: 'higher' | 'lower' | null;
  before: number | null;
  now: number | null;
  /** One for each point of the level, in the same order. */
  values: Array<number | null>;
}

export interface GameSessionItem {
  id: string;
  at: string;
  day: string;
  accuracy: number | null;
  timeSec: number | null;
  durationSec: number | null;
  earlier: boolean;
  settings: Array<{ label: string; value: string }>;
  counts: Array<{ label: string; count: number; rate: number | null }>;
  notices: string[];
}

export interface GameLevel extends InsightProgress {
  measures: GameMeasure[];
  /** Days on which a setting was different from the session before. */
  settingChanges: Array<{ day: string; label: string; before: string; now: string }>;
  /** This period only, newest first. */
  sessions: GameSessionItem[];
}

export interface PlayedGame {
  gameId: string;
  gameName: string;
  /** In the chosen period. */
  sessions: number;
  lastPlayed: string;
}

export interface GameAnalytics {
  from: string;
  to: string;
  previousFrom: string;
  /** Every game this patient ever finished, the last one played first. */
  games: PlayedGame[];
  gameId: string | null;
  gameName: string | null;
  /** Levels played in this period, the last one played first. They are never put together. */
  levels: GameLevel[];
  /** Sessions of the other version of the game, which cannot be compared with this one. */
  otherVersionSessions: number;
  scoringNote: string | null;
  truncated: boolean;
}

/** Accuracy and time to answer always have their own chart. */
const MAIN_MEASURES = ['accuracy', 'reaction'];
const PLAIN_MEANING: Record<string, string> = {
  wrongTapRate: 'Share of tries that hit something other than the target.',
  missRate: 'Share of tries that hit empty space.',
  duration: 'How long one session took on average.',
  efficiency: 'Accuracy divided by the time to answer, so it rises when both improve. Use it only within this game.',
};

function measureValue(id: string, rows: readonly InsightSession[]): number | null {
  const totals = buildGameSessionAnalytics(rows as unknown as StoredGameSession[]).totals;
  if (id === 'efficiency') return totals.efficiency;
  if (id === 'wrongTapRate') return totals.wrongTapRate;
  if (id === 'missRate') return totals.missRate;
  if (id === 'duration') return totals.avgDurationSec;
  return null;
}

function settingChanges(rows: readonly InsightSession[], timeZone: string): GameLevel['settingChanges'] {
  const last = new Map<string, string>();
  const changes: GameLevel['settingChanges'] = [];
  for (const row of rows) {
    for (const [label, now] of Array.from(sessionSettings(row))) {
      const before = last.get(label);
      if (before && before !== now) changes.push({ day: calendarDayKey(row.recordedAt, timeZone), label, before, now });
      last.set(label, now);
    }
  }
  return changes;
}

function sessionItem(row: GameSessionRow, point: InsightProgress['points'][number]): GameSessionItem {
  const report = formatSessionReport(row as unknown as StoredGameSession);
  return {
    id: row.id,
    at: row.recordedAt,
    day: point.day,
    accuracy: point.accuracy,
    timeSec: point.timeSec,
    durationSec: report.duration.seconds,
    earlier: point.earlier,
    settings: Array.from(sessionSettings(row), ([label, value]) => ({ label, value })),
    counts: report.counts,
    notices: report.notices.filter((notice) => notice !== REBUILT_TIME_NOTICE && notice !== AVERAGE_TIME_NOTICE),
  };
}

/** One game of one patient, level by level. `sessions` cover the chosen days and as many days before them. */
export function buildGameAnalytics(input: {
  games: ReadonlyArray<{ gameId: string; sessions: number; lastPlayedAt: string }>;
  gameId: string | null;
  sessions: readonly GameSessionRow[];
  truncated?: boolean;
  from: string;
  to: string;
  timeZone: string;
  plan: readonly InsightPlanItem[];
}): GameAnalytics {
  const { gameId, from, to, timeZone, plan } = input;
  const nameOf = (id: string) => (isTherapyModuleId(id) ? GAME_CATALOG[id].name : id);
  const dayOf = (iso: string) => calendarDayKey(iso, timeZone);
  const length = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const previousFrom = shiftUtcDateKey(from, -length);
  const inside = input.sessions
    .filter((row) => row.gameId === gameId && dayOf(row.recordedAt) >= previousFrom && dayOf(row.recordedAt) <= to)
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const rows = latestStyle(inside, inside) as GameSessionRow[];

  const byLevel = new Map<string, GameSessionRow[]>();
  for (const row of rows) byLevel.set(row.levelId ?? '', [...(byLevel.get(row.levelId ?? '') ?? []), row]);
  const levels = Array.from(byLevel.values())
    .map((all) => {
      const before = all.filter((row) => dayOf(row.recordedAt) < from);
      const now = all.slice(before.length);
      return { all, before, now };
    })
    .filter(({ now }) => now.length > 0)
    .sort((a, b) => b.now[b.now.length - 1].recordedAt.localeCompare(a.now[a.now.length - 1].recordedAt))
    .map(({ all, before, now }): GameLevel => {
      const progress = levelProgress({ gameId: gameId!, levelId: all[0].levelId, before, now, plan, timeZone });
      const usable = (list: readonly InsightSession[]) => list.filter((row) => !isEarlierScoring(row));
      return {
        ...progress,
        measures: analyticsMetricsForGame(gameId!)
          .filter((metric) => !MAIN_MEASURES.includes(metric.id))
          .sort((a, b) => Number(a.id === 'efficiency') - Number(b.id === 'efficiency'))
          .map((metric) => ({
            id: metric.id,
            label: metric.label,
            unit: metric.unit as GameMeasure['unit'],
            meaning: (gameId === 'geoboard' && metric.id.endsWith('Rate') ? null : PLAIN_MEANING[metric.id]) ?? metric.meaning,
            better: metric.id === 'duration' ? null : metric.id === 'efficiency' ? ('higher' as const) : ('lower' as const),
            before: measureValue(metric.id, usable(before)),
            now: measureValue(metric.id, usable(now)),
            values: all.map((row) => measureValue(metric.id, [row])),
          }))
          .filter((measure) => measure.values.some((value) => value != null)),
        settingChanges: settingChanges(all, timeZone),
        sessions: now.map((row, index) => sessionItem(row, progress.points[before.length + index])).reverse(),
      };
    });

  return {
    from,
    to,
    previousFrom,
    games: input.games
      .map((game) => ({
        gameId: game.gameId,
        gameName: nameOf(game.gameId),
        sessions: game.sessions,
        lastPlayed: dayOf(game.lastPlayedAt),
      }))
      .sort((a, b) => b.lastPlayed.localeCompare(a.lastPlayed) || a.gameName.localeCompare(b.gameName)),
    gameId,
    gameName: gameId ? nameOf(gameId) : null,
    levels,
    otherVersionSessions: inside.length - rows.length,
    scoringNote: earlierScoringNote(rows),
    truncated: input.truncated ?? false,
  };
}
