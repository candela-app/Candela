import { reactionStatsFromMs, validReactionSamples } from './game-logic';
import { GAME_CATALOG, MODULE_LEVELS, PEDIATRIC_GAME_FAMILIES, isTherapyModuleId } from './game-registry';
import { efficiencyIndex, round1, sessionAccuracy, sessionErrorRate } from './session-metrics';
import type { AnalyticsMetricId } from './session-analytics-copy';
import { extractSessionDetail, type SessionDetail } from './session-detail';
import { PERSISTABLE_SESSION_ENDED_BY, type DeviceTier, type SessionResultData, type TherapyModuleId } from './types';

export const GAME_SESSION_METRICS_VERSION = 1;

export type DailyAggMode = 'pooled' | 'best';

export interface CreateGameSessionPayload {
  clientEventId: string;
  gameId: TherapyModuleId;
  levelId?: string | null;
  deviceTier?: DeviceTier | string | null;
  recordedAt: string;
  durationSec: number;
  correct: number;
  wrongTaps: number;
  misses: number;
  timeouts: number;
  accuracy: number;
  avgReactionSec: number;
  medianReactionSec: number;
  efficiencyIndex: number;
  reactionMs: number[];
  stimuliCount: number;
  gameName: string;
  bgColor?: string;
  stimulusColor?: string;
  contrastPercent?: number;
  metricsVersion: number;
  /**
   * Sanitized game-specific document. Absent on sessions saved before detail existed.
   * Do not send top-level detailVersion — the API derives detail_version from this.
   */
  detail?: SessionDetail | null;
}

export interface StoredGameSession {
  id: string;
  sessionNumber: number;
  gameId: TherapyModuleId;
  levelId: string | null;
  deviceTier: string | null;
  recordedAt: string;
  durationSec: number;
  correct: number;
  wrongTaps: number;
  misses: number;
  timeouts: number;
  accuracy: number;
  avgReactionSec: number;
  medianReactionSec: number;
  efficiencyIndex: number;
  reactionMs: number[];
  stimuliCount: number;
  gameName: string;
  bgColor?: string | null;
  stimulusColor?: string | null;
  contrastPercent?: number | null;
  metricsVersion: number;
  detail?: SessionDetail | null;
  detailVersion?: number | null;
}

export interface DailyPlotSessionTip {
  sessionNumber: number;
  recordedAt: string;
  accuracy: number;
  avgReactionSec: number;
  durationSec: number;
  efficiencyIndex: number;
  wrongTaps: number;
  misses: number;
  timeouts: number;
  gameId?: TherapyModuleId | string;
  gameName?: string;
}

export interface DailyPlotPoint {
  date: string;
  pooledAccuracy: number;
  pooledAvgReactionSec: number;
  pooledMedianReactionSec: number;
  pooledEfficiency: number;
  wrongTapRate: number;
  missRate: number;
  timeoutRate: number;
  sessionCount: number;
  /** Mean sitting length (seconds) of finished plays in the bucket. */
  pooledDurationSec: number;
  /** Best-of-day: highest accuracy / lowest RT / highest efficiency / shortest sitting. */
  bestAccuracy: number;
  bestAvgReactionSec: number;
  bestEfficiency: number;
  bestDurationSec: number;
  sessions: DailyPlotSessionTip[];
}

export interface GameSessionAnalytics {
  sessions: StoredGameSession[];
  daily: DailyPlotPoint[];
  totals: {
    sessionCount: number;
    lastPlayedAt: string | null;
    avgAccuracy: number | null;
    avgReactionSec: number | null;
    efficiency: number | null;
    wrongTapRate: number | null;
    missRate: number | null;
    avgDurationSec: number | null;
    normalGameCount: number;
    pediatricGameCount: number;
  };
  preliminary: boolean;
}

/** Map a results-card title to a catalog module. Look Pursuit is stored as computer_vision. */
export function inferTherapyModuleId(gameName: string): TherapyModuleId | null {
  const n = (gameName || '').toLowerCase();
  if (n.includes('rotatory')) return 'rotatory';
  if (n.includes('sorting')) return 'sorting';
  if (n.includes('bee')) return 'bee_tracing';
  if (n.includes('look pursuit') || n.includes('gaze hold')) return 'computer_vision';
  if (n.includes('pursuit')) return 'pursuit';
  if (n.includes('bubble chase') || n.includes('mobile target')) return 'mobile_target';
  if (n.includes('geoboard') || n.includes('draw a pattern')) return 'geoboard';
  if (n.includes('peripheral')) return 'peripheral_view';
  if (n.includes('crowded') || n.includes('number search')) return 'number_search';
  if (n.includes('hold the code') || n.includes('pattern match')) return 'pattern_match';
  if (n.includes('location memory')) return 'location_memory';
  if (n.includes('direction sense')) return 'direction_sense';
  if (n.includes('familiar')) return 'familiar_faces';
  const byCatalog = Object.values(GAME_CATALOG).find((entry) => n.includes(entry.name.toLowerCase()));
  return byCatalog ? byCatalog.id : null;
}

function knownLevelId(gameId: TherapyModuleId, candidate: string | null | undefined): string | null {
  if (!candidate) return null;
  const levels = MODULE_LEVELS[gameId] ?? [];
  if (levels.some((level) => level.id === candidate)) return candidate;
  const lower = candidate.toLowerCase();
  return levels.find((level) => level.name.toLowerCase() === lower)?.id ?? null;
}

function matchLevelFromGameName(gameId: TherapyModuleId, gameName: string): string | null {
  const n = (gameName || '').toLowerCase();
  const levels = [...(MODULE_LEVELS[gameId] ?? [])].sort((a, b) => b.id.length - a.id.length);
  for (const level of levels) {
    if (n.includes(`(${level.id})`) || n.includes(` ${level.id}`) || n.includes(`-${level.id}`)) {
      return level.id;
    }
    if (n.includes(level.name.toLowerCase())) return level.id;
  }
  return null;
}

/** Map a finished play onto a catalog level id, or null when unknown. */
export function inferTherapyLevelId(gameId: TherapyModuleId, data: SessionResultData): string | null {
  const extra = data as SessionResultData & Record<string, unknown>;
  const fromField = knownLevelId(gameId, typeof extra.levelId === 'string' ? extra.levelId : null);
  if (fromField) return fromField;

  switch (gameId) {
    case 'rotatory': {
      const mode = extra.mode;
      const variant = extra.alphabetVariant;
      if (mode === 'colors') return 'colors';
      if (mode === 'numbers') return 'numbers';
      if (mode === 'alphabets' && (variant === 'uppercase' || variant === 'lowercase')) return variant;
      break;
    }
    case 'sorting':
      break;
    case 'bee_tracing':
      return knownLevelId(gameId, typeof extra.pathType === 'string' ? extra.pathType : null);
    case 'pursuit':
    case 'computer_vision':
      return knownLevelId(gameId, typeof extra.movementPattern === 'string' ? extra.movementPattern : null);
    case 'mobile_target': {
      const mode = extra.gameMode;
      const variant = extra.alphabetVariant;
      if (mode === 'colors') return 'colors';
      if (mode === 'numbers') return 'numbers';
      if (mode === 'alphabets' && (variant === 'uppercase' || variant === 'lowercase')) return variant;
      break;
    }
    case 'geoboard':
      if (extra.boardId != null) return knownLevelId(gameId, String(extra.boardId));
      break;
    case 'peripheral_view':
      return knownLevelId(gameId, typeof extra.peripheralField === 'string' ? extra.peripheralField : null);
    case 'number_search':
      return 'standard';
    case 'pattern_match':
      return extra.stimulusMode === 'compound' ? 'compound' : extra.stimulusMode === 'digits' ? 'standard' : null;
    case 'location_memory':
      if (extra.playMode === 'pairs') return 'match';
      if (typeof extra.activeCellsConfigured === 'number' && extra.activeCellsConfigured <= 5) return 'practice';
      if (extra.playMode === 'recall') return 'standard';
      break;
    case 'direction_sense': {
      const transform = extra.transformMode;
      if (transform === 'flip') return 'flip';
      if (transform === 'straighten' || transform === 'mixed') return 'straighten';
      if (transform === 'face') return 'face';
      break;
    }
    default:
      break;
  }

  return matchLevelFromGameName(gameId, data.gameName);
}

export function utcDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/** Throws when `timeZone` is not an IANA name. */
export function assertIanaTimeZone(timeZone: string): string {
  try {
    Intl.DateTimeFormat('en-US', { timeZone });
  } catch {
    throw new Error(`Invalid IANA time zone: ${timeZone}`);
  }
  return timeZone;
}

export function resolvedTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) return assertIanaTimeZone(tz);
  } catch {
    /* use UTC when the runtime zone cannot be resolved */
  }
  return 'UTC';
}

function zonedParts(instant: Date, timeZone: string): { year: string; month: string; day: string; hour: string; minute: string; second: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const map: Record<string, string> = {};
  for (const part of parts) map[part.type] = part.value;
  let hour = map.hour || '00';
  if (hour === '24') hour = '00';
  return {
    year: map.year || '1970',
    month: map.month || '01',
    day: map.day || '01',
    hour,
    minute: map.minute || '00',
    second: map.second || '00',
  };
}

/** Calendar date YYYY-MM-DD of an instant in an IANA time zone. */
export function calendarDayKey(iso: string, timeZone: string): string {
  assertIanaTimeZone(timeZone);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  const parts = zonedParts(d, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function calendarMonthKey(iso: string, timeZone: string): string {
  return calendarDayKey(iso, timeZone).slice(0, 7);
}

function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - instant.getTime();
}

/** Local midnight of a YYYY-MM-DD calendar date, as a UTC instant. */
export function localMidnightUtc(dateKey: string, timeZone: string): Date {
  assertIanaTimeZone(timeZone);
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) throw new Error(`Invalid calendar date: ${dateKey}`);
  let utc = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  for (let pass = 0; pass < 3; pass += 1) {
    const next = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - zoneOffsetMs(new Date(utc), timeZone);
    if (next === utc) break;
    utc = next;
  }
  return new Date(utc);
}

/**
 * Inclusive local dates become a half-open UTC interval [start, endExclusive).
 * `to` is the first instant of the day after the end date in that zone.
 */
export function localInclusiveRangeToUtc(
  fromDate: string,
  toDate: string,
  timeZone: string,
): { start: string; endExclusive: string } {
  const startKey = fromDate <= toDate ? fromDate : toDate;
  const endKey = fromDate <= toDate ? toDate : fromDate;
  const start = localMidnightUtc(startKey, timeZone);
  const endExclusive = localMidnightUtc(shiftUtcDateKey(endKey, 1), timeZone);
  if (endExclusive.getTime() <= start.getTime()) {
    throw new Error('Invalid local date range');
  }
  return { start: start.toISOString(), endExclusive: endExclusive.toISOString() };
}

/** Rejects fixed offsets such as +05:30 alongside non-IANA timezone names. Blank defaults to UTC. */
const FIXED_OFFSET_ZONE = /^(?:GMT|UTC)?[+-]\d{1,2}(?::?\d{2})?$/i;
const STRICT_CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function assertStrictIanaTimeZone(rawTimeZone?: string): string {
  const trimmed = rawTimeZone?.trim() ?? '';
  if (!trimmed) {
    return 'UTC';
  }
  if (FIXED_OFFSET_ZONE.test(trimmed)) {
    throw new Error(`Invalid IANA time zone: ${trimmed}`);
  }
  return assertIanaTimeZone(trimmed);
}

/** Validates strict YYYY-MM-DD syntax and rejects impossible calendar dates such as 2026-02-31. */
export function assertCalendarDayKey(dateKey: string): string {
  const trimmed = dateKey.trim();
  if (!STRICT_CALENDAR_DAY.test(trimmed)) {
    throw new Error(`Invalid calendar date: ${dateKey}`);
  }
  const [y, m, d] = trimmed.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) {
    throw new Error(`Invalid calendar date: ${dateKey}`);
  }
  return trimmed;
}

export interface StrictLocalPeriod {
  from: string;
  to: string;
  timeZone: string;
  startInclusive: string;
  endExclusive: string;
}

/**
 * Single strict converter from { from, to, timeZone } into a half-open UTC interval [startInclusive, endExclusive).
 * Omitted dates default to the Last 30 local calendar days in `timeZone` (or UTC when omitted).
 */
export function resolveStrictLocalPeriod(input?: {
  from?: string;
  to?: string;
  timeZone?: string;
  now?: Date;
}): StrictLocalPeriod {
  const timeZone = assertStrictIanaTimeZone(input?.timeZone);
  const rawFrom = input?.from?.trim() ?? '';
  const rawTo = input?.to?.trim() ?? '';
  if ((rawFrom && !rawTo) || (!rawFrom && rawTo)) {
    throw new Error('from and to are required together');
  }
  let from: string;
  let to: string;
  if (!rawFrom && !rawTo) {
    const today = calendarDayKey((input?.now ?? new Date()).toISOString(), timeZone);
    from = shiftUtcDateKey(today, -29);
    to = today;
  } else {
    from = assertCalendarDayKey(rawFrom);
    to = assertCalendarDayKey(rawTo);
    if (from > to) {
      throw new Error('Invalid local date range: from must be on or before to');
    }
  }
  const start = localMidnightUtc(from, timeZone);
  const end = localMidnightUtc(shiftUtcDateKey(to, 1), timeZone);
  if (end.getTime() <= start.getTime()) {
    throw new Error('Invalid local date range');
  }
  return {
    from,
    to,
    timeZone,
    startInclusive: start.toISOString(),
    endExclusive: end.toISOString(),
  };
}

/** API `from` / `to` instants. `to` is exclusive. Date-only strings are not sent. */
export function analyticsQueryRange(
  from: string,
  to: string,
  timeZone: string,
): { from?: string; to?: string } {
  assertIanaTimeZone(timeZone);
  const query: { from?: string; to?: string } = {};
  if (from && to) {
    const range = localInclusiveRangeToUtc(from, to, timeZone);
    query.from = range.start;
    query.to = range.endExclusive;
    return query;
  }
  if (from) query.from = localMidnightUtc(from, timeZone).toISOString();
  if (to) query.to = localMidnightUtc(shiftUtcDateKey(to, 1), timeZone).toISOString();
  return query;
}

function shiftLocalDayKey(dayKey: string, deltaDays: number): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  const date = new Date(year, (month || 1) - 1, (day || 1) + deltaDays);
  const nextMonth = String(date.getMonth() + 1).padStart(2, '0');
  const nextDay = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${nextMonth}-${nextDay}`;
}

/** Consecutive local days with a finished play, still open if the latest day is today or yesterday. */
export function consistencyStreak(recordedAts: string[], now = new Date(), timeZone = resolvedTimeZone()): number {
  const days = new Set<string>();
  for (const iso of recordedAts) {
    const key = calendarDayKey(iso, timeZone);
    if (key !== 'unknown') days.add(key);
  }
  if (days.size === 0) return 0;
  let latest = '';
  days.forEach((day) => {
    if (day > latest) latest = day;
  });
  const today = calendarDayKey(now.toISOString(), timeZone);
  if (latest !== today && latest !== shiftLocalDayKey(today, -1)) return 0;
  let streak = 0;
  let cursor = latest;
  while (days.has(cursor)) {
    streak += 1;
    cursor = shiftLocalDayKey(cursor, -1);
  }
  return streak;
}

/** Finished protocols only. Quits / abandoned plays must not enter analytics. */
export function sessionResultShouldPersist(data: SessionResultData): boolean {
  if (data.abandoned) return false;
  if (data.endedBy === 'abandoned') return false;
  if (data.endedBy != null && !PERSISTABLE_SESSION_ENDED_BY.has(data.endedBy)) return false;
  return true;
}

export function payloadFromSessionResult(
  data: SessionResultData,
  extra?: { gameId?: TherapyModuleId; levelId?: string | null; deviceTier?: string | null },
): CreateGameSessionPayload | null {
  if (!sessionResultShouldPersist(data)) return null;
  const gameId = extra?.gameId || inferTherapyModuleId(data.gameName);
  if (!gameId || !isTherapyModuleId(gameId)) return null;
  const clientEventId = data.clientEventId || `${data.recordedAt || data.date}-${data.durationSec}-${data.correct}`;
  const levelId = extra?.levelId || inferTherapyLevelId(gameId, data);
  const deviceTier =
    extra?.deviceTier ??
    (typeof (data as { deviceTier?: unknown }).deviceTier === 'string'
      ? (data as { deviceTier?: string }).deviceTier
      : null);
  const detail = extractSessionDetail(gameId, data, { levelId: levelId || null, deviceTier }, true);
  return {
    clientEventId,
    gameId,
    levelId: levelId || undefined,
    deviceTier: extra?.deviceTier || undefined,
    recordedAt: data.recordedAt || new Date().toISOString(),
    durationSec: Math.max(0, Math.round(Number(data.durationSec) || 0)),
    correct: Math.max(0, Math.round(Number(data.correct) || 0)),
    wrongTaps: Math.max(0, Math.round(Number(data.wrongTaps) || 0)),
    misses: Math.max(0, Math.round(Number(data.misses) || 0)),
    timeouts: Math.max(0, Math.round(Number(data.timeouts) || 0)),
    accuracy: data.accuracy,
    avgReactionSec: data.avgReactionSec,
    medianReactionSec: data.medianReactionSec,
    efficiencyIndex: data.efficiencyIndex ?? 0,
    reactionMs: Array.isArray(data.reactionMs) ? data.reactionMs.slice(0, 5000) : [],
    stimuliCount: Math.max(0, Math.round(Number(data.stimuliCount) || 0)),
    gameName: data.gameName,
    bgColor: data.bgColor,
    stimulusColor: data.stimulusColor,
    contrastPercent: data.contrastPercent,
    metricsVersion: GAME_SESSION_METRICS_VERSION,
    detail,
  };
}

function attemptsOf(row: StoredGameSession): number {
  return row.correct + row.wrongTaps + row.misses + row.timeouts;
}

function mixedGameIds(sessions: StoredGameSession[]): boolean {
  return new Set(sessions.map((row) => row.gameId)).size > 1;
}

/**
 * Non-Bee charts use count-derived accuracy.
 * Bee charts use the stored path-adherence percent. Rows are not rewritten.
 */
export function chartAccuracy(
  row: Pick<StoredGameSession, 'gameId' | 'correct' | 'wrongTaps' | 'misses' | 'timeouts' | 'accuracy'>,
): number {
  if (row.gameId === 'bee_tracing') return round1(Number.isFinite(row.accuracy) ? row.accuracy : 0);
  return sessionAccuracy(row.correct, row.wrongTaps + row.misses + row.timeouts);
}

/** Completed rounds only when stimuliCount and correct agree. Otherwise one sitting, one vote. */
function beeRoundWeight(row: Pick<StoredGameSession, 'stimuliCount' | 'correct'>): number {
  if (row.stimuliCount > 0 && row.correct > 0 && row.stimuliCount === row.correct) return row.stimuliCount;
  return 1;
}

/** Stored mean applies only when no sample list was saved. A rejected list yields 0. */
function cleanedAvgSec(row: Pick<StoredGameSession, 'reactionMs' | 'avgReactionSec'>): number {
  const samples = row.reactionMs;
  if (Array.isArray(samples) && samples.length > 0) {
    const stats = reactionStatsFromMs(samples);
    return stats.count > 0 ? stats.avgSec : 0;
  }
  return Number.isFinite(row.avgReactionSec) && row.avgReactionSec > 0 ? row.avgReactionSec : 0;
}

function sessionChartEfficiency(row: StoredGameSession): number {
  return efficiencyIndex(chartAccuracy(row), cleanedAvgSec(row));
}

function pooledChartAccuracy(rows: StoredGameSession[]): number {
  if (rows.length === 0) return 0;
  if (rows[0].gameId === 'bee_tracing') {
    const weights = rows.map(beeRoundWeight);
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    if (weightSum <= 0) return 0;
    return round1(rows.reduce((sum, row, index) => sum + chartAccuracy(row) * weights[index], 0) / weightSum);
  }
  let correct = 0;
  let errors = 0;
  for (const row of rows) {
    correct += row.correct;
    errors += row.wrongTaps + row.misses + row.timeouts;
  }
  return sessionAccuracy(correct, errors);
}

export type SessionCalendarOptions = { timeZone?: string };

function bucketKey(iso: string, timeZone: string | undefined, month: boolean): string {
  if (!timeZone) return month ? utcMonthKey(iso) : utcDateKey(iso);
  return month ? calendarMonthKey(iso, timeZone) : calendarDayKey(iso, timeZone);
}

export function poolSessionsByDate(
  sessions: StoredGameSession[],
  options?: SessionCalendarOptions,
): DailyPlotPoint[] {
  if (mixedGameIds(sessions)) return [];
  if (options?.timeZone) assertIanaTimeZone(options.timeZone);
  return poolSessionsByKey(sessions, (row) => bucketKey(row.recordedAt, options?.timeZone, false));
}

export function utcMonthKey(iso: string): string {
  return utcDateKey(iso).slice(0, 7);
}

export function poolSessionsByMonth(
  sessions: StoredGameSession[],
  options?: SessionCalendarOptions,
): DailyPlotPoint[] {
  if (mixedGameIds(sessions)) return [];
  if (options?.timeZone) assertIanaTimeZone(options.timeZone);
  return poolSessionsByKey(sessions, (row) => bucketKey(row.recordedAt, options?.timeZone, true));
}

function poolSessionsByKey(
  sessions: StoredGameSession[],
  keyOf: (row: StoredGameSession) => string,
): DailyPlotPoint[] {
  const byKey = new Map<string, StoredGameSession[]>();
  for (const row of sessions) {
    const key = keyOf(row);
    const list = byKey.get(key) || [];
    list.push(row);
    byKey.set(key, list);
  }
  const keys = Array.from(byKey.keys()).sort();
  return keys.map((date) => {
    const rows = byKey.get(date) || [];
    const allRt: number[] = [];
    let correct = 0;
    let wrongTaps = 0;
    let misses = 0;
    let timeouts = 0;
    for (const row of rows) {
      correct += row.correct;
      wrongTaps += row.wrongTaps;
      misses += row.misses;
      timeouts += row.timeouts;
      allRt.push(...(row.reactionMs || []));
    }
    const errorCount = wrongTaps + misses + timeouts;
    const pooledAccuracy = pooledChartAccuracy(rows);
    const reaction = reactionStatsFromMs(allRt);
    const storedMeans = rows
      .filter((row) => !Array.isArray(row.reactionMs) || row.reactionMs.length === 0)
      .map((row) => row.avgReactionSec)
      .filter((value) => Number.isFinite(value) && value > 0);
    const pooledAvgReactionSec =
      reaction.count > 0
        ? reaction.avgSec
        : storedMeans.length
          ? round1(storedMeans.reduce((sum, value) => sum + value, 0) / storedMeans.length)
          : 0;
    const pooledEfficiency = efficiencyIndex(pooledAccuracy, pooledAvgReactionSec);
    const attemptTotal = correct + errorCount;
    const bestAccuracy = rows.reduce((max, row) => Math.max(max, chartAccuracy(row)), 0);
    const rts = rows.map(cleanedAvgSec).filter((value) => value > 0);
    const bestAvgReactionSec = rts.length ? Math.min(...rts) : 0;
    const efficiencies = rows.map(sessionChartEfficiency).filter((value) => value > 0);
    const bestEfficiency = efficiencies.length ? Math.max(...efficiencies) : 0;
    const durations = rows.map((r) => r.durationSec).filter((v) => v > 0);
    const pooledDurationSec = durations.length
      ? round1(durations.reduce((sum, v) => sum + v, 0) / durations.length)
      : 0;
    const bestDurationSec = durations.length ? Math.min(...durations) : 0;
    return {
      date,
      pooledAccuracy,
      pooledAvgReactionSec,
      pooledMedianReactionSec: reaction.medianSec,
      pooledEfficiency,
      wrongTapRate: sessionErrorRate(wrongTaps, attemptTotal),
      missRate: sessionErrorRate(misses, attemptTotal),
      timeoutRate: sessionErrorRate(timeouts, attemptTotal),
      sessionCount: rows.length,
      pooledDurationSec,
      bestAccuracy,
      bestAvgReactionSec,
      bestEfficiency,
      bestDurationSec,
      sessions: rows
        .slice()
        .sort((a, b) => a.sessionNumber - b.sessionNumber)
        .map((row) => ({
          sessionNumber: row.sessionNumber,
          recordedAt: row.recordedAt,
          accuracy: chartAccuracy(row),
          avgReactionSec: cleanedAvgSec(row),
          durationSec: row.durationSec,
          efficiencyIndex: sessionChartEfficiency(row),
          wrongTaps: row.wrongTaps,
          misses: row.misses,
          timeouts: row.timeouts,
          gameId: row.gameId,
          gameName: row.gameName,
        })),
    };
  });
}

export function selectDailyWindow(daily: DailyPlotPoint[], maxDates?: number): DailyPlotPoint[] {
  if (!maxDates || daily.length <= maxDates) return daily;
  return daily.slice(daily.length - maxDates);
}

export const ANALYTICS_VISIBLE_DAYS = 7;
export const ANALYTICS_VISIBLE_MONTH_DAYS = 30;
export const ANALYTICS_VISIBLE_MONTHS = 12;

export type AnalyticsTimeScale = 'week' | 'month' | 'year';

export const ANALYTICS_SCALE_LABEL: Record<AnalyticsTimeScale, string> = {
  week: 'Week',
  month: 'Month',
  year: 'Year',
};

export function zoomOutScale(scale: AnalyticsTimeScale): AnalyticsTimeScale {
  if (scale === 'week') return 'month';
  return 'year';
}

export function zoomInScale(scale: AnalyticsTimeScale): AnalyticsTimeScale {
  if (scale === 'year') return 'month';
  return 'week';
}

export function analyticsVisibleSlots(scale: AnalyticsTimeScale): number {
  if (scale === 'year') return ANALYTICS_VISIBLE_MONTHS;
  if (scale === 'month') return ANALYTICS_VISIBLE_MONTH_DAYS;
  return ANALYTICS_VISIBLE_DAYS;
}

export function shiftUtcDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function emptyDailyPlotPoint(date: string): DailyPlotPoint {
  return {
    date,
    pooledAccuracy: 0,
    pooledAvgReactionSec: 0,
    pooledMedianReactionSec: 0,
    pooledEfficiency: 0,
    wrongTapRate: 0,
    missRate: 0,
    timeoutRate: 0,
    sessionCount: 0,
    pooledDurationSec: 0,
    bestAccuracy: 0,
    bestAvgReactionSec: 0,
    bestEfficiency: 0,
    bestDurationSec: 0,
    sessions: [],
  };
}

/** Fill calendar days so a week viewport can scroll across history. Days with no play stay empty. */
export function padDailyCalendar(
  daily: DailyPlotPoint[],
  options?: { from?: string; to?: string; visibleDays?: number; nowIso?: string; timeZone?: string },
): DailyPlotPoint[] {
  const visible = Math.max(2, options?.visibleDays ?? ANALYTICS_VISIBLE_DAYS);
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const today = options?.timeZone ? calendarDayKey(nowIso, options.timeZone) : utcDateKey(nowIso);
  const played = daily.map((p) => p.date).filter(Boolean).sort();
  const defaultStart = shiftUtcDateKey(today, -(visible - 1));
  let start = options?.from || (played[0] && played[0] < defaultStart ? played[0] : defaultStart);
  let end = options?.to || today;
  if (end < start) {
    const swap = start;
    start = end;
    end = swap;
  }
  let span = 1;
  for (let key = start; key < end; key = shiftUtcDateKey(key, 1)) span += 1;
  if (span < visible) start = shiftUtcDateKey(end, -(visible - 1));

  const byDate = new Map(daily.map((p) => [p.date, p]));
  const out: DailyPlotPoint[] = [];
  for (let key = start; key <= end && out.length < 400; key = shiftUtcDateKey(key, 1)) {
    out.push(byDate.get(key) ?? emptyDailyPlotPoint(key));
  }
  return out;
}

export function shiftUtcMonthKey(monthKey: string, months: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1 + months, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthKeyFromOption(value: string, timeZone?: string): string {
  if (/^\d{4}-\d{2}$/.test(value)) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(0, 7);
  return timeZone ? calendarMonthKey(value, timeZone) : utcMonthKey(value);
}

export function padMonthlyCalendar(
  monthly: DailyPlotPoint[],
  options?: { from?: string; to?: string; visibleMonths?: number; nowIso?: string; timeZone?: string },
): DailyPlotPoint[] {
  const visible = Math.max(2, options?.visibleMonths ?? ANALYTICS_VISIBLE_MONTHS);
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const todayMonth = options?.timeZone ? calendarMonthKey(nowIso, options.timeZone) : utcMonthKey(nowIso);
  const played = monthly.map((p) => p.date.slice(0, 7)).filter(Boolean).sort();
  const defaultStart = shiftUtcMonthKey(todayMonth, -(visible - 1));
  const fromMonth = options?.from ? monthKeyFromOption(options.from, options.timeZone) : '';
  const toMonth = options?.to ? monthKeyFromOption(options.to, options.timeZone) : '';
  let start = fromMonth || (played[0] && played[0] < defaultStart ? played[0] : defaultStart);
  let end = toMonth || todayMonth;
  if (end < start) {
    const swap = start;
    start = end;
    end = swap;
  }
  let span = 1;
  for (let key = start; key < end; key = shiftUtcMonthKey(key, 1)) span += 1;
  if (span < visible) start = shiftUtcMonthKey(end, -(visible - 1));

  const byMonth = new Map(monthly.map((p) => [p.date.slice(0, 7), { ...p, date: p.date.slice(0, 7) }]));
  const out: DailyPlotPoint[] = [];
  for (let key = start; key <= end && out.length < 240; key = shiftUtcMonthKey(key, 1)) {
    out.push(byMonth.get(key) ?? emptyDailyPlotPoint(key));
  }
  return out;
}

export function plotPointsForScale(
  sessions: StoredGameSession[],
  daily: DailyPlotPoint[],
  scale: AnalyticsTimeScale,
  options?: { from?: string; to?: string; nowIso?: string; timeZone?: string },
): DailyPlotPoint[] {
  if (scale === 'year') {
    return padMonthlyCalendar(poolSessionsByMonth(sessions, { timeZone: options?.timeZone }), {
      from: options?.from,
      to: options?.to,
      nowIso: options?.nowIso,
      timeZone: options?.timeZone,
    });
  }
  return padDailyCalendar(daily, {
    from: options?.from,
    to: options?.to,
    nowIso: options?.nowIso,
    timeZone: options?.timeZone,
    visibleDays: analyticsVisibleSlots(scale),
  });
}

function plotDateParts(date: string): { y: number; m: number; d: number } {
  const bits = date.split('-').map(Number);
  return { y: bits[0] || 2026, m: bits[1] || 1, d: bits[2] || 1 };
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function utcMonthName(m: number, style: 'long' | 'short' = 'short'): string {
  const i = Math.min(11, Math.max(0, m - 1));
  return style === 'long' ? LONG_MONTHS[i] : SHORT_MONTHS[i];
}

const MONTH_TICK_DAYS = new Set([1, 8, 15, 22]);

/** Bottom axis title: week = Date, month = Month (September), year = `2026` or `2025–2026`. */
export function formatPlotAxisName(
  points: Array<Pick<DailyPlotPoint, 'date'>>,
  scale: AnalyticsTimeScale,
): string {
  if (scale === 'week') return 'Date';
  if (scale === 'month') {
    if (!points.length) return 'Month';
    const last = plotDateParts(points[points.length - 1].date);
    return `Month (${utcMonthName(last.m, 'long')})`;
  }
  if (!points.length) return 'Year';
  const last = plotDateParts(points[points.length - 1].date);
  const first = plotDateParts(points[0].date);
  return first.y === last.y ? String(last.y) : `${first.y}–${last.y}`;
}

/** Calendar date on week/month, month name on year. */
export function formatPlotTick(date: string, scale: AnalyticsTimeScale): string {
  const p = plotDateParts(date);
  if (scale === 'year') return utcMonthName(p.m);
  return `${p.d} ${utcMonthName(p.m)} ${p.y}`;
}

export function shouldDrawPlotTick(
  date: string,
  scale: AnalyticsTimeScale,
  index: number,
  total: number,
): boolean {
  if (scale !== 'month') return true;
  const { d } = plotDateParts(date);
  if (MONTH_TICK_DAYS.has(d)) return true;
  return index === 0 || index === total - 1;
}

export function formatPlotTooltip(date: string, scale: AnalyticsTimeScale): string {
  const p = plotDateParts(date);
  if (scale === 'year') return `${utcMonthName(p.m)} ${p.y}`;
  return `${p.d} ${utcMonthName(p.m)} ${p.y}`;
}

export function dailyHasPlay(point: DailyPlotPoint): boolean {
  return point.sessionCount > 0;
}

/** Efficiency values that are not strictly positive are gaps, not plotted points. */
export function dailyMetricPlotted(
  point: DailyPlotPoint,
  metric: AnalyticsMetricId,
  agg: DailyAggMode,
): boolean {
  if (!dailyHasPlay(point)) return false;
  if (metric === 'efficiency') return yValueForDaily(point, metric, agg) > 0;
  return true;
}

export function dailyLinePath(
  points: DailyPlotPoint[],
  x: (index: number) => number,
  y: (value: number) => number,
  metric: AnalyticsMetricId,
  agg: DailyAggMode,
): string {
  const parts: string[] = [];
  let drawing = false;
  points.forEach((point, index) => {
    if (!dailyMetricPlotted(point, metric, agg)) {
      drawing = false;
      return;
    }
    const px = x(index).toFixed(1);
    const py = y(yValueForDaily(point, metric, agg)).toFixed(1);
    parts.push(`${drawing ? 'L' : 'M'} ${px} ${py}`);
    drawing = true;
  });
  return parts.join(' ');
}

export function dailyPolylineSegments(
  points: DailyPlotPoint[],
  x: (index: number) => number,
  y: (value: number) => number,
  metric: AnalyticsMetricId,
  agg: DailyAggMode,
): string[] {
  const segments: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length >= 2) segments.push(current.join(' '));
    current = [];
  };
  points.forEach((point, index) => {
    if (!dailyMetricPlotted(point, metric, agg)) {
      flush();
      return;
    }
    current.push(`${x(index)},${y(yValueForDaily(point, metric, agg))}`);
  });
  flush();
  return segments;
}

export function yValueForDaily(
  point: DailyPlotPoint,
  metric: AnalyticsMetricId,
  agg: DailyAggMode,
): number {
  if (metric === 'accuracy') return agg === 'best' ? point.bestAccuracy : point.pooledAccuracy;
  if (metric === 'reaction') return agg === 'best' ? point.bestAvgReactionSec : point.pooledAvgReactionSec;
  if (metric === 'efficiency') return agg === 'best' ? point.bestEfficiency : point.pooledEfficiency;
  if (metric === 'duration') return agg === 'best' ? point.bestDurationSec : point.pooledDurationSec;
  if (metric === 'wrongTapRate') return point.wrongTapRate;
  return point.missRate;
}

function emptyAnalytics(): GameSessionAnalytics {
  return {
    sessions: [],
    daily: [],
    totals: {
      sessionCount: 0,
      lastPlayedAt: null,
      avgAccuracy: null,
      avgReactionSec: null,
      efficiency: null,
      wrongTapRate: null,
      missRate: null,
      avgDurationSec: null,
      normalGameCount: 0,
      pediatricGameCount: 0,
    },
    preliminary: false,
  };
}

export function buildGameSessionAnalytics(
  sessions: StoredGameSession[],
  options?: { maxDates?: number; timeZone?: string },
): GameSessionAnalytics {
  const sorted = sessions.slice().sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  if (mixedGameIds(sorted)) return emptyAnalytics();
  const dailyAll = poolSessionsByDate(sorted, { timeZone: options?.timeZone });
  const daily = selectDailyWindow(dailyAll, options?.maxDates);
  const playedDates = daily.filter((point) => point.sessionCount > 0).length;
  const attemptWeighted = sorted.length === 0 ? null : pooledChartAccuracy(sorted);
  const pediatricIds = new Set<string>(PEDIATRIC_GAME_FAMILIES.flatMap((family) => family.moduleIds));
  const normalGames = new Set<string>();
  const pediatricGames = new Set<string>();
  let correct = 0;
  let wrongTaps = 0;
  let misses = 0;
  let timeouts = 0;
  const reactionMs: number[] = [];
  const durations: number[] = [];
  const sessionReaction: number[] = [];
  for (const row of sorted) {
    correct += row.correct;
    wrongTaps += row.wrongTaps;
    misses += row.misses;
    timeouts += row.timeouts;
    const samples = row.reactionMs;
    if (Array.isArray(samples) && samples.length > 0) {
      reactionMs.push(...samples);
    } else if (Number.isFinite(row.avgReactionSec) && row.avgReactionSec > 0) {
      sessionReaction.push(row.avgReactionSec);
    }
    if (row.durationSec > 0) durations.push(row.durationSec);
    if (pediatricIds.has(row.gameId)) pediatricGames.add(row.gameId);
    else normalGames.add(row.gameId);
  }
  const attemptTotal = correct + wrongTaps + misses + timeouts;
  const reaction = reactionStatsFromMs(reactionMs);
  const avgReactionSec =
    sorted.length === 0
      ? null
      : reaction.count > 0
        ? reaction.avgSec
        : sessionReaction.length
          ? round1(sessionReaction.reduce((sum, value) => sum + value, 0) / sessionReaction.length)
          : null;
  const efficiency =
    attemptWeighted != null && avgReactionSec != null && avgReactionSec > 0
      ? efficiencyIndex(attemptWeighted, avgReactionSec)
      : null;
  return {
    sessions: sorted,
    daily,
    totals: {
      sessionCount: sorted.length,
      lastPlayedAt: sorted.length ? sorted[sorted.length - 1].recordedAt : null,
      avgAccuracy: attemptWeighted,
      avgReactionSec,
      efficiency,
      wrongTapRate: attemptTotal > 0 ? sessionErrorRate(wrongTaps, attemptTotal) : null,
      missRate: attemptTotal > 0 ? sessionErrorRate(misses, attemptTotal) : null,
      avgDurationSec: durations.length
        ? round1(durations.reduce((sum, value) => sum + value, 0) / durations.length)
        : null,
      normalGameCount: normalGames.size,
      pediatricGameCount: pediatricGames.size,
    },
    preliminary: playedDates > 0 && playedDates < 5,
  };
}

export interface SingleGameChartPerformance {
  label: 'Path adherence' | 'Accuracy' | null;
  value: number | null;
}

/** One game uses the chart total. More than one game has no combined score. */
export function singleGameChartPerformance(rows: StoredGameSession[]): SingleGameChartPerformance {
  if (new Set(rows.map((row) => row.gameId)).size > 1) return { label: null, value: null };
  const totals = buildGameSessionAnalytics(rows).totals;
  const gameId = rows[0]?.gameId;
  if (!gameId || totals.sessionCount === 0 || totals.avgAccuracy == null) return { label: null, value: null };
  return {
    label: gameId === 'bee_tracing' ? 'Path adherence' : 'Accuracy',
    value: totals.avgAccuracy,
  };
}

export interface NewSessionMetricInput {
  gameId: string;
  correct: number;
  wrongTaps: number;
  misses: number;
  timeouts: number;
  accuracy: number;
  reactionMs: number[];
}

export interface NormalizedSessionMetrics {
  accuracy: number;
  avgReactionSec: number;
  medianReactionSec: number;
  efficiencyIndex: number;
  reactionMs: number[];
}

/**
 * Metrics for a new insert only. Bee keeps stored path adherence.
 * Other games recompute accuracy from counts. Invalid reaction samples are dropped.
 * Does not read or write an existing row.
 */
export function normalizeNewSessionMetrics(
  input: NewSessionMetricInput,
): { ok: true; metrics: NormalizedSessionMetrics } | { ok: false; reason: string } {
  const reactionMs = validReactionSamples(input.reactionMs || []).slice(0, 5000);
  const reaction = reactionStatsFromMs(reactionMs);
  if (input.gameId === 'bee_tracing') {
    if (!Number.isFinite(input.accuracy) || input.accuracy < 0 || input.accuracy > 100) {
      return { ok: false, reason: 'Bee path adherence must be from 0 to 100' };
    }
    const accuracy = round1(input.accuracy);
    return {
      ok: true,
      metrics: {
        accuracy,
        avgReactionSec: reaction.avgSec,
        medianReactionSec: reaction.medianSec,
        efficiencyIndex: efficiencyIndex(accuracy, reaction.avgSec),
        reactionMs,
      },
    };
  }
  const accuracy = sessionAccuracy(input.correct, input.wrongTaps + input.misses + input.timeouts);
  return {
    ok: true,
    metrics: {
      accuracy,
      avgReactionSec: reaction.avgSec,
      medianReactionSec: reaction.medianSec,
      efficiencyIndex: efficiencyIndex(accuracy, reaction.avgSec),
      reactionMs,
    },
  };
}

/**
 * A retry returns the stored row before normalization.
 * The caller must not save or recompute when kind is `existing`.
 */
export function prepareGameSessionInsert<T>(
  existing: T | null,
  input: NewSessionMetricInput,
):
  | { kind: 'existing'; record: T }
  | { kind: 'insert'; metrics: NormalizedSessionMetrics }
  | { kind: 'reject'; reason: string } {
  if (existing) return { kind: 'existing', record: existing };
  const normalized = normalizeNewSessionMetrics(input);
  if (!normalized.ok) return { kind: 'reject', reason: normalized.reason };
  return { kind: 'insert', metrics: normalized.metrics };
}
