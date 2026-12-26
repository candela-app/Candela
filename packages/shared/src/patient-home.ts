import type { PrescriptionGameChange } from './prescription-timeline';
import { calendarDayKey, resolvedTimeZone, shiftUtcDateKey } from './game-session';

/** Games suggested for one day, unless the patient's doctor chose another number. */
export const DEFAULT_GAMES_PER_DAY = 4;
export const MAX_GAMES_PER_DAY = 10;

/** One change to a patient's plan, as the patient sees it. */
export interface PatientPlanChange {
  changedAt: string;
  isFirst: boolean;
  changes: PrescriptionGameChange[];
}

interface PracticeRow {
  gameId: string;
  recordedAt: string;
  durationSec: number;
}

/**
 * The games to suggest today: those not played for the longest time, never played first.
 * Only earlier days count, so the list stays the same while the patient plays through it.
 */
export function gamesForToday(
  planGameIds: readonly string[],
  sessions: readonly Pick<PracticeRow, 'gameId' | 'recordedAt'>[],
  now = new Date(),
  timeZone = resolvedTimeZone(),
  perDay = DEFAULT_GAMES_PER_DAY,
): string[] {
  const today = calendarDayKey(now.toISOString(), timeZone);
  const lastPlayed = new Map<string, string>();
  for (const row of sessions) {
    const day = calendarDayKey(row.recordedAt, timeZone);
    if (day === 'unknown' || day >= today) continue;
    if (day > (lastPlayed.get(row.gameId) ?? '')) lastPlayed.set(row.gameId, day);
  }
  return planGameIds
    .map((id, index) => ({ id, index, day: lastPlayed.get(id) ?? '' }))
    .sort((a, b) => (a.day === b.day ? a.index - b.index : a.day < b.day ? -1 : 1))
    .slice(0, perDay)
    .map(({ id }) => id);
}

export interface PracticeDay {
  day: string;
  sessions: number;
  games: number;
  durationSec: number;
}

/** One entry for every day in the range, oldest first, including days without practice. */
export function practiceByDay(
  sessions: readonly PracticeRow[],
  from: string,
  to: string,
  timeZone = resolvedTimeZone(),
): PracticeDay[] {
  const found = new Map<string, { sessions: number; games: Set<string>; durationSec: number }>();
  for (const row of sessions) {
    const day = calendarDayKey(row.recordedAt, timeZone);
    if (day === 'unknown' || day < from || day > to) continue;
    const entry = found.get(day) ?? { sessions: 0, games: new Set<string>(), durationSec: 0 };
    entry.sessions += 1;
    entry.games.add(row.gameId);
    entry.durationSec += Math.max(0, row.durationSec || 0);
    found.set(day, entry);
  }
  const days: PracticeDay[] = [];
  for (let day = from; day <= to; day = shiftUtcDateKey(day, 1)) {
    const entry = found.get(day);
    days.push({
      day,
      sessions: entry?.sessions ?? 0,
      games: entry?.games.size ?? 0,
      durationSec: entry?.durationSec ?? 0,
    });
  }
  return days;
}

export type MilestoneKind = 'sessions' | 'days' | 'games';

export interface Milestone {
  kind: MilestoneKind;
  target: number;
  current: number;
  reached: boolean;
}

const MILESTONE_TARGETS: Record<MilestoneKind, number[]> = {
  sessions: [1, 10, 50, 100, 250, 500],
  days: [3, 7, 14, 30, 60, 100],
  games: [3, 6, 10],
};

/** Milestones count practice only, never scores. */
export function practiceMilestones(totals: Record<MilestoneKind, number>): Milestone[] {
  return (Object.keys(MILESTONE_TARGETS) as MilestoneKind[]).flatMap((kind) =>
    MILESTONE_TARGETS[kind].map((target) => ({
      kind,
      target,
      current: Math.min(totals[kind], target),
      reached: totals[kind] >= target,
    })),
  );
}

/** The unreached milestone the patient is closest to, or null when all are reached. */
export function nextMilestone(milestones: readonly Milestone[]): Milestone | null {
  return milestones
    .filter((item) => !item.reached)
    .reduce<Milestone | null>(
      (best, item) => (!best || item.current / item.target > best.current / best.target ? item : best),
      null,
    );
}
