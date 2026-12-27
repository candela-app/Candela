import { calendarDayKey, shiftUtcDateKey } from './game-session';
import { GAME_CATALOG, isTherapyModuleId } from './game-registry';
import { buildLevelAnalytics, type LevelAnalyticsRow } from './level-analytics';
import { practiceByDay, type PracticeDay } from './patient-home';
import { DAY_MS } from './patient-follow-up';
import { latestPeripheralStyleOnly } from './peripheral-blink-logic';
import { DAY_PARTS, type WeekComparison } from './practice-totals';
import { assignmentLevelName } from './prescription-coverage';
import { earlierScoringNote, isEarlierScoring } from './scoring-version';

/** How many days, today included, the insights of one patient can cover. */
export const INSIGHT_DAYS = [7, 30, 90] as const;
export type InsightDays = (typeof INSIGHT_DAYS)[number];

/** With fewer sessions than this on either side, a change says little. */
export const INSIGHT_MIN_SESSIONS = 5;
/** Smaller changes happen from one session to the next. */
export const INSIGHT_ACCURACY_POINTS = 10;
export const INSIGHT_TIME_SHARE = 0.15;

const QUIET_FROM_DAYS = 4;
const LESS_FROM_SESSIONS = 4;
const NEW_PLAN_DAYS = 3;
const CHECKS_SHOWN = 3;

export interface InsightSession extends LevelAnalyticsRow {
  id: string;
  durationSec: number;
  gameName: string;
  deviceTier: string | null;
  contrastPercent: number | null;
  metricsVersion: number;
}

export interface InsightPlanItem {
  moduleId: string;
  levels: string[];
}

/**
 * `settings`: the game was mostly played with other settings before, so better or worse cannot be told.
 * `mixed`: accuracy and speed moved in opposite directions.
 */
export type InsightVerdict = 'better' | 'lower' | 'steady' | 'mixed' | 'settings' | 'few';

export interface InsightAverages {
  sessions: number;
  accuracy: number | null;
  timeSec: number | null;
}

export interface InsightPoint {
  at: string;
  day: string;
  accuracy: number | null;
  timeSec: number | null;
  /** Saved before the scoring of this game was corrected. Not part of the averages. */
  earlier: boolean;
}

export interface InsightProgress {
  gameId: string;
  gameName: string;
  levelId: string | null;
  levelName: string;
  inPlan: boolean;
  verdict: InsightVerdict;
  accuracyLabel: string;
  timeLabel: string;
  before: InsightAverages;
  now: InsightAverages;
  changedSettings: Array<{ label: string; before: string; now: string }>;
  /** Both periods, oldest first. */
  points: InsightPoint[];
}

export interface InsightPlanGame {
  gameId: string;
  gameName: string;
  daysPlayed: number;
  /** Null when it was never played. */
  lastPlayed: string | null;
}

export interface InsightCheck {
  id: string;
  text: string;
  view: 'sessions' | 'analytics' | 'prescription';
  /** The game to open there, when the point is about one game. */
  gameId?: string;
  levelId?: string | null;
}

export interface PatientInsights {
  days: InsightDays;
  from: string;
  to: string;
  previousFrom: string;
  /** The day the account was ready, when that is inside the period. Earlier days are not counted. */
  startedOn: string | null;
  summary: string[];
  daysCounted: number;
  daysPractised: number;
  sessions: WeekComparison;
  practisedDays: WeekComparison;
  /** False when the patient was not here for the whole period before. */
  comparable: boolean;
  usualMinutes: number | null;
  longestBreak: { days: number; from: string; to: string } | null;
  calendar: PracticeDay[];
  planChanges: string[];
  plan: InsightPlanGame[];
  notInPlan: string[];
  /** Sessions by weekday from Monday, then by `DAY_PARTS`. */
  times: number[][];
  /** The part of the day with at least half of the sessions, when there is one. */
  usualPart: number | null;
  devices: Array<{ label: string; sessions: number }>;
  progress: InsightProgress[];
  checks: InsightCheck[];
  scoringNote: string | null;
  truncated: boolean;
}

const DEVICES: Record<string, string> = { mobile: 'Phone', tablet: 'Tablet', tv: 'TV or computer' };
const PART_WORDS = ['in the morning', 'in the afternoon', 'in the evening', 'at night'];
const SETTINGS: Array<[key: string, label: string, unit: string]> = [
  ['difficulty', 'Difficulty', ''],
  ['speedPxPerSec', 'Speed', ' px/s'],
  ['decoyCount', 'Other bubbles', ''],
  ['toleranceBandPx', 'Path width', ' px'],
  ['choiceCount', 'Choices', ''],
  ['activeCellsConfigured', 'Numbers to find', ''],
  ['codeLength', 'Code length', ''],
  ['flashMs', 'Shown for', ' ms'],
  ['timeLimitSec', 'Time limit', ' s'],
  ['targetTimeoutSec', 'Time limit', ' s'],
  ['recallSecPerTarget', 'Time limit', ' s'],
  ['triangleSidePx', 'Triangle size', ' px'],
];

const nameOf = (gameId: string): string => (isTherapyModuleId(gameId) ? GAME_CATALOG[gameId].name : gameId);
const plural = (value: number, word: string) => `${value} ${word}${value === 1 ? '' : 's'}`;
const total = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);

export function insightDayLabel(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function list(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const daysApart = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** Weekday from Monday = 0, and the part of the day, by the doctor's clock. */
function localTime(timeZone: string): (iso: string) => { weekday: number; part: number } | null {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', hour: '2-digit', hourCycle: 'h23' });
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return (iso) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    const parts = format.formatToParts(date);
    const read = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    const hour = Number(read('hour'));
    return { weekday: names.indexOf(read('weekday')), part: hour < 5 || hour >= 21 ? 3 : hour < 12 ? 0 : hour < 17 ? 1 : 2 };
  };
}

/** The settings of one session that make its game easier or harder. */
export function sessionSettings(row: InsightSession): Map<string, string> {
  const found = new Map<string, string>();
  if (row.deviceTier) found.set('Device', DEVICES[row.deviceTier] ?? row.deviceTier);
  if (row.contrastPercent != null) found.set('Contrast', `${row.contrastPercent}%`);
  const detail = row.detail as Record<string, unknown> | null | undefined;
  for (const [key, label, unit] of SETTINGS) {
    const saved = detail?.[key];
    const value = saved && typeof saved === 'object' ? (saved as { value?: unknown }).value : saved;
    if (typeof value === 'string' && value) found.set(label, value[0].toUpperCase() + value.slice(1));
    else if (typeof value === 'number' && Number.isFinite(value)) {
      found.set(label, value === 0 && unit.trim() ? 'Off' : `${Math.round(value)}${unit}`);
    }
  }
  return found;
}

function mostUsed(rows: readonly InsightSession[], label: string): string | null {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = sessionSettings(row).get(label);
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return Array.from(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function changedSettings(before: readonly InsightSession[], now: readonly InsightSession[]) {
  const labels = new Set(now.flatMap((row) => Array.from(sessionSettings(row).keys())));
  return Array.from(labels).flatMap((label) => {
    const [old, current] = [mostUsed(before, label), mostUsed(now, label)];
    return old && current && old !== current ? [{ label, before: old, now: current }] : [];
  });
}

function averages(gameId: string, levelId: string, timeZone: string, rows: readonly InsightSession[]): InsightAverages {
  const result = buildLevelAnalytics({ gameId, levelId, timeZone, rows });
  if (result.status !== 'ok') return { sessions: rows.length, accuracy: null, timeSec: null };
  return { sessions: rows.length, accuracy: result.performanceValue, timeSec: result.reactionMeanSec };
}

export type MeasureChange = 'better' | 'worse' | 'same';

/** Percentages are compared in points, everything else by its share. Null when there is nothing to compare. */
export function measureChange(input: {
  before: number | null;
  now: number | null;
  unit: '%' | 's' | '';
  better: 'higher' | 'lower';
}): MeasureChange | null {
  const { before, now, unit, better } = input;
  if (before == null || now == null) return null;
  let up: boolean;
  if (unit === '%') {
    // Rounded as on the page, so that the word always fits the numbers shown.
    const points = Math.round(now) - Math.round(before);
    if (Math.abs(points) < INSIGHT_ACCURACY_POINTS) return 'same';
    up = points > 0;
  } else {
    if (before <= 0) return null;
    const share = (now - before) / before;
    if (Math.abs(share) < INSIGHT_TIME_SHARE) return 'same';
    up = share > 0;
  }
  return up === (better === 'higher') ? 'better' : 'worse';
}

/** False when a period has too few sessions, or the game was played with other settings. */
export const canCompare = (verdict: InsightVerdict): boolean => verdict !== 'few' && verdict !== 'settings';

function verdictOf(before: InsightAverages, now: InsightAverages, settingsChanged: boolean): InsightVerdict {
  if (before.sessions < INSIGHT_MIN_SESSIONS || now.sessions < INSIGHT_MIN_SESSIONS) return 'few';
  const accuracy = measureChange({ before: before.accuracy, now: now.accuracy, unit: '%', better: 'higher' });
  if (accuracy == null) return 'few';
  if (settingsChanged) return 'settings';
  const time = measureChange({ before: before.timeSec, now: now.timeSec, unit: 's', better: 'lower' }) ?? 'same';
  if (accuracy === time || time === 'same') return accuracy === 'better' ? 'better' : accuracy === 'worse' ? 'lower' : 'steady';
  if (accuracy === 'same') return time === 'better' ? 'better' : 'lower';
  return 'mixed';
}

const VERDICT_ORDER: InsightVerdict[] = ['lower', 'mixed', 'settings', 'better', 'steady', 'few'];

/** One level of one game: this period next to the one before. Rows are oldest first. */
export function levelProgress(input: {
  gameId: string;
  levelId: string | null;
  before: readonly InsightSession[];
  now: readonly InsightSession[];
  plan: readonly InsightPlanItem[];
  timeZone: string;
}): InsightProgress {
  const { gameId, levelId, before, now, plan, timeZone } = input;
  // `buildLevelAnalytics` needs a level, also for older sessions saved without one.
  const calculationLevel = levelId || 'not_recorded';
  const asLevel = (rows: readonly InsightSession[]) => rows.map((row) => ({ ...row, levelId: calculationLevel }));
  const usable = (rows: readonly InsightSession[]) => asLevel(rows.filter((row) => !isEarlierScoring(row)));
  const [usableBefore, usableNow] = [usable(before), usable(now)];
  const averageBefore = averages(gameId, calculationLevel, timeZone, usableBefore);
  const averageNow = averages(gameId, calculationLevel, timeZone, usableNow);
  const changed = changedSettings(usableBefore, usableNow);
  const labels = buildLevelAnalytics({ gameId, levelId: calculationLevel, timeZone, rows: [] });
  return {
    gameId,
    gameName: nameOf(gameId),
    levelId: levelId || null,
    levelName: levelId ? assignmentLevelName(gameId, levelId) : 'Level not recorded',
    inPlan: plan.some((item) => item.moduleId === gameId && (item.levels.length === 0 || item.levels.includes(levelId ?? ''))),
    verdict: verdictOf(averageBefore, averageNow, changed.length > 0),
    accuracyLabel: (labels.status === 'ok' && labels.performanceLabel) || 'Accuracy',
    timeLabel: (labels.status === 'ok' && labels.reactionLabel) || 'Time to answer',
    before: averageBefore,
    now: averageNow,
    changedSettings: changed,
    points: asLevel([...before, ...now]).map((row) => {
      const one = averages(gameId, calculationLevel, timeZone, [row]);
      return {
        at: row.recordedAt,
        day: calendarDayKey(row.recordedAt, timeZone),
        accuracy: one.accuracy,
        timeSec: one.timeSec,
        earlier: isEarlierScoring(row),
      };
    }),
  };
}

function buildProgress(
  previous: readonly InsightSession[],
  current: readonly InsightSession[],
  plan: readonly InsightPlanItem[],
  timeZone: string,
): InsightProgress[] {
  const groups = new Map<string, { gameId: string; levelId: string | null; before: InsightSession[]; now: InsightSession[] }>();
  const add = (side: 'before' | 'now', rows: readonly InsightSession[]) => {
    for (const row of rows) {
      const key = `${row.gameId}|${row.levelId ?? ''}`;
      const group = groups.get(key) ?? { gameId: row.gameId, levelId: row.levelId, before: [], now: [] };
      group[side].push(row);
      groups.set(key, group);
    }
  };
  add('before', previous);
  add('now', current);

  return Array.from(groups.values())
    .filter((group) => group.now.length > 0 && group.gameId !== 'computer_vision')
    .map((group) => levelProgress({ ...group, plan, timeZone }))
    .sort(
      (a, b) =>
        VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict) ||
        b.now.sessions - a.now.sessions ||
        a.gameName.localeCompare(b.gameName) ||
        a.levelName.localeCompare(b.levelName),
    );
}

/** The longest run of days without practice, today left out because it is not over. */
function longestBreak(calendar: readonly PracticeDay[]): PatientInsights['longestBreak'] {
  let best: PatientInsights['longestBreak'] = null;
  let start = -1;
  const past = calendar.slice(0, -1);
  past.forEach((day, index) => {
    if (day.sessions > 0) {
      start = -1;
      return;
    }
    if (start < 0) start = index;
    const days = index - start + 1;
    if (!best || days > best.days) best = { days, from: past[start].day, to: day.day };
  });
  return best;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * How one patient is doing, from finished sessions only. It states facts, not causes or medical conclusions.
 * `sessions` cover the chosen days and the same number of days before them.
 */
export function buildPatientInsights(input: {
  sessions: readonly InsightSession[];
  truncated?: boolean;
  days: InsightDays;
  timeZone: string;
  /** When the account was ready to use. */
  since: string;
  /** Over all finished sessions, also older than the ones above. */
  firstPracticeAt: string | null;
  lastPlayedAt: Readonly<Record<string, string>>;
  plan: readonly InsightPlanItem[];
  planStartedAt: string | null;
  /** Every time the plan was changed after it was first made. */
  planChanges: readonly string[];
  now?: Date;
}): PatientInsights {
  const { days, timeZone, plan } = input;
  const dayOf = (iso: string) => calendarDayKey(iso, timeZone);
  const to = dayOf((input.now ?? new Date()).toISOString());
  const from = shiftUtcDateKey(to, 1 - days);
  const previousFrom = shiftUtcDateKey(from, -days);
  const all = [...input.sessions]
    .filter((row) => dayOf(row.recordedAt) !== 'unknown')
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const current = all.filter((row) => dayOf(row.recordedAt) >= from && dayOf(row.recordedAt) <= to);
  const previous = all.filter((row) => dayOf(row.recordedAt) >= previousFrom && dayOf(row.recordedAt) < from);

  // A session saved before the account date means the patient was already here.
  const accountDay = dayOf(input.since);
  const firstPractice = input.firstPracticeAt ? dayOf(input.firstPracticeAt) : accountDay;
  const firstDay = firstPractice < accountDay ? firstPractice : accountDay;
  const startedOn = firstDay > from && firstDay <= to ? firstDay : null;
  const comparable = firstDay <= previousFrom;
  const calendar = practiceByDay(current, from, to, timeZone);
  const counted = startedOn ? calendar.filter((day) => day.day >= startedOn) : calendar;
  const practised = calendar.filter((day) => day.sessions > 0);
  const practisedBefore = practiceByDay(previous, previousFrom, shiftUtcDateKey(from, -1), timeZone).filter((day) => day.sessions > 0);

  const times = Array.from({ length: 7 }, () => DAY_PARTS.map(() => 0));
  const clock = localTime(timeZone);
  for (const row of current) {
    const time = clock(row.recordedAt);
    if (time) times[time.weekday][time.part] += 1;
  }
  const parts = DAY_PARTS.map((_, part) => total(times.map((day) => day[part])));
  const topPart = parts.indexOf(Math.max(...parts));
  const usualPart = current.length >= INSIGHT_MIN_SESSIONS && parts[topPart] * 2 >= current.length ? topPart : null;

  const daysPlayed = (gameId: string) =>
    new Set(current.filter((row) => row.gameId === gameId).map((row) => dayOf(row.recordedAt))).size;
  const planGames = plan
    .map(({ moduleId }) => ({
      gameId: moduleId,
      gameName: nameOf(moduleId),
      daysPlayed: daysPlayed(moduleId),
      lastPlayed: input.lastPlayedAt[moduleId] ? dayOf(input.lastPlayedAt[moduleId]) : null,
    }))
    .sort((a, b) => b.daysPlayed - a.daysPlayed || a.gameName.localeCompare(b.gameName));
  const skipped = planGames.filter((game) => game.daysPlayed === 0);
  const inPlan = new Set(plan.map((item) => item.moduleId));
  const planChanges = Array.from(new Set(input.planChanges.map(dayOf))).filter((day) => day >= from && day <= to).sort();

  const progress = buildProgress(latestStyle(previous, all), latestStyle(current, all), plan, timeZone);
  const devices = new Map<string, number>();
  for (const { deviceTier } of current) {
    const label = deviceTier ? (DEVICES[deviceTier] ?? deviceTier) : 'Not recorded';
    devices.set(label, (devices.get(label) ?? 0) + 1);
  }
  const usual = median(practised.map((day) => day.durationSec));

  const checks: InsightCheck[] = [];
  const last = Object.values(input.lastPlayedAt).map(dayOf).sort().pop() ?? null;
  const quietDays = daysApart(last ?? firstDay, to);
  const period = `the last ${days} days`;
  const titled = (row: InsightProgress) => `${row.gameName} (${row.levelName})`;
  if (plan.length === 0) {
    checks.push({ id: 'no_plan', text: 'No games in the plan yet.', view: 'prescription' });
  }
  if (quietDays >= QUIET_FROM_DAYS) {
    checks.push({
      id: 'quiet',
      text: last ? `No practice for ${quietDays} days. The last was on ${insightDayLabel(last)}.` : `Has not played yet, ${quietDays} days after the account was ready.`,
      view: 'sessions',
    });
  } else if (comparable && previous.length >= LESS_FROM_SESSIONS && current.length * 2 <= previous.length) {
    checks.push({
      id: 'less',
      text: `Half as many sessions as in the ${days} days before, or fewer: ${current.length} against ${previous.length}.`,
      view: 'sessions',
    });
  }
  const lower = progress.filter((row) => row.verdict === 'lower');
  if (lower.length > 0) {
    const [first] = lower;
    const change = planChanges.length > 0 ? ` The plan was changed on ${insightDayLabel(planChanges[planChanges.length - 1])}.` : '';
    checks.push({
      id: 'lower',
      text:
        lower.length === 1
          ? `${titled(first)} is lower: accuracy ${Math.round(first.before.accuracy!)}% before, ${Math.round(first.now.accuracy!)}% now.${change}`
          : `Lower in ${list(lower.slice(0, 3).map(titled))}${lower.length > 3 ? ` and ${lower.length - 3} more` : ''}.${change}`,
      view: 'analytics',
      gameId: first.gameId,
      levelId: first.levelId,
    });
  }
  const planIsNew = input.planStartedAt ? daysApart(dayOf(input.planStartedAt), to) < NEW_PLAN_DAYS : false;
  if (skipped.length > 0 && current.length > 0 && !planIsNew) {
    checks.push({
      id: 'skipped',
      text: `In the plan but not played in ${period}: ${list(skipped.map((game) => game.gameName))}.`,
      view: 'prescription',
    });
  }

  const summary: string[] = [];
  if (current.length === 0) {
    summary.push(`No finished session in ${period}.`);
  } else {
    const when =
      current.length < INSIGHT_MIN_SESSIONS ? '' : usualPart != null ? `, mostly ${PART_WORDS[usualPart]}` : ', at different times of the day';
    summary.push(`Practised on ${practised.length} of ${plural(counted.length, 'day')}${when}.`);
    const named = (verdict: InsightVerdict) => Array.from(new Set(progress.filter((row) => row.verdict === verdict).map(titled)));
    const better = named('better');
    const some = (names: string[]) => (names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : list(names));
    if (better.length > 0) summary.push(`Better in ${some(better)}.`);
    if (lower.length > 0) summary.push(`Lower in ${some(named('lower'))}.`);
    if (better.length + lower.length === 0) {
      summary.push(
        progress.some((row) => row.verdict !== 'few') ? 'No game is clearly better or lower than before.' : 'Not enough sessions yet to compare any game with before.',
      );
    }
    if (skipped.length > 0) summary.push(`${plural(skipped.length, 'game')} in the plan not played.`);
  }

  return {
    days,
    from,
    to,
    previousFrom,
    startedOn,
    summary,
    daysCounted: counted.length,
    daysPractised: practised.length,
    sessions: { now: current.length, before: previous.length },
    practisedDays: { now: practised.length, before: practisedBefore.length },
    comparable,
    usualMinutes: usual == null ? null : Math.max(1, Math.round(usual / 60)),
    longestBreak: current.length > 0 ? longestBreak(counted) : null,
    calendar,
    planChanges,
    plan: planGames,
    notInPlan: Array.from(new Set(current.map((row) => row.gameId))).filter((id) => !inPlan.has(id)).map(nameOf),
    times,
    usualPart,
    devices: Array.from(devices, ([label, sessions]) => ({ label, sessions })).sort((a, b) => b.sessions - a.sessions),
    progress,
    checks: checks.slice(0, CHECKS_SHOWN),
    scoringNote: earlierScoringNote(all),
    truncated: input.truncated ?? false,
  };
}

/** Peripheral View has two versions that cannot be compared. Only the one played last counts, in both periods. */
export function latestStyle(rows: readonly InsightSession[], all: readonly InsightSession[]): InsightSession[] {
  const kept = new Set(latestPeripheralStyleOnly(all).map((row) => row.id));
  return rows.filter((row) => kept.has(row.id));
}
