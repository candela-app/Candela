import { describe, expect, it } from 'vitest';
import { gamesForToday, nextMilestone, practiceByDay, practiceMilestones } from './patient-home';

const now = new Date('2026-12-26T10:00:00Z');
const play = (gameId: string, recordedAt: string, durationSec = 60) => ({ gameId, recordedAt, durationSec });
const today = (plan: string[], rows: ReturnType<typeof play>[]) => gamesForToday(plan, rows, now, 'Asia/Kolkata', 2);

describe('games for today', () => {
  const plan = ['a', 'b', 'c', 'd'];

  it('suggests games never played first, then the ones played longest ago', () => {
    expect(today(plan, [])).toEqual(['a', 'b']);
    expect(today(plan, [play('a', '2026-12-25T06:00:00Z'), play('b', '2026-12-25T06:00:00Z')])).toEqual(['c', 'd']);
    expect(
      today(plan, [
        play('a', '2026-12-25T06:00:00Z'), play('b', '2026-12-22T06:00:00Z'),
        play('c', '2026-12-23T06:00:00Z'), play('d', '2026-12-24T06:00:00Z'), play('b', '2026-12-20T06:00:00Z'),
      ]),
    ).toEqual(['b', 'c']);
  });

  it('keeps the same games after they are played today', () => {
    expect(today(plan, [play('a', '2026-12-26T06:00:00Z')])).toEqual(['a', 'b']);
  });

  it("uses the patient's own day, not the UTC day", () => {
    // 19:00 UTC on the 25th is already the 26th in India.
    expect(today(plan, [play('a', '2026-12-25T19:00:00Z')])).toEqual(['a', 'b']);
  });

  it('returns the whole plan when it is short, and nothing for an empty plan', () => {
    expect(today(['a'], [])).toEqual(['a']);
    expect(today([], [])).toEqual([]);
  });
});

describe('practice by day', () => {
  it('fills days without practice and adds up the others', () => {
    const rows = [
      play('a', '2026-12-30T06:00:00Z', 30), play('a', '2026-12-30T07:00:00Z', 90),
      play('b', '2027-01-01T06:00:00Z', 60), play('b', '2026-12-01T06:00:00Z'),
    ];
    expect(practiceByDay(rows, '2026-12-30', '2027-01-01', 'Asia/Kolkata')).toEqual([
      { day: '2026-12-30', sessions: 2, games: 1, durationSec: 120 },
      { day: '2026-12-31', sessions: 0, games: 0, durationSec: 0 },
      { day: '2027-01-01', sessions: 1, games: 1, durationSec: 60 },
    ]);
  });
});

describe('milestones', () => {
  it('marks what is reached and picks the closest one left', () => {
    const list = practiceMilestones({ sessions: 9, days: 3, games: 3 });
    expect(list.filter((item) => item.reached).map((item) => `${item.kind} ${item.target}`)).toEqual([
      'sessions 1', 'days 3', 'games 3',
    ]);
    expect(nextMilestone(list)).toMatchObject({ kind: 'sessions', target: 10, current: 9 });
    expect(nextMilestone(practiceMilestones({ sessions: 900, days: 900, games: 13 }))).toBeNull();
  });
});
