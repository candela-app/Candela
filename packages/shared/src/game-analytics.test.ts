import { describe, expect, it } from 'vitest';
import { buildGameAnalytics, type GameSessionRow } from './game-analytics';

let id = 0;
/** One Pursuit session on a day of December or November 2026, at noon UTC. */
function play(day: string, partial: Partial<GameSessionRow> & { score?: number; speed?: number } = {}): GameSessionRow {
  const { score = 80, speed, ...rest } = partial;
  id += 1;
  return {
    id: `s${id}`, sessionNumber: id, gameId: 'pursuit', levelId: 'circular', recordedAt: `${day}T12:00:00.000Z`, durationSec: 60,
    correct: score, wrongTaps: 100 - score, misses: 0, timeouts: 0, accuracy: score, avgReactionSec: 1, reactionMs: [], stimuliCount: 100,
    gameName: 'Pursuit', deviceTier: 'mobile', contrastPercent: 100, metricsVersion: 2,
    detail: speed
      ? ({ detailVersion: 1, status: 'ok', gameId: 'pursuit', notices: [], movementPattern: null, context: { deviceTier: 'mobile', levelId: 'circular' }, speedPxPerSec: { value: speed, unit: 'px/s', source: 'measured' } } as never)
      : null,
    ...rest,
  };
}
const build = (sessions: GameSessionRow[], partial = {}) =>
  buildGameAnalytics({
    games: [{ gameId: 'pursuit', sessions: 1, lastPlayedAt: '2026-12-20T12:00:00.000Z' }], gameId: 'pursuit', sessions,
    from: '2026-12-11', to: '2026-12-20', timeZone: 'UTC', plan: [], ...partial,
  });
const days = (from: number, count: number) => Array.from({ length: count }, (_, index) => `2026-12-${String(from + index).padStart(2, '0')}`);

describe('buildGameAnalytics', () => {
  it('compares with as many days before, and lists only this period', () => {
    const [level] = build([
      play('2026-11-30', { score: 10 }),
      ...days(1, 5).map((day) => play(day, { score: 60 })),
      ...days(11, 5).map((day) => play(day, { score: 90 })),
    ]).levels;
    expect(level).toMatchObject({ verdict: 'better', before: { sessions: 5, accuracy: 60 }, now: { sessions: 5, accuracy: 90 } });
    expect(level.sessions.map((session) => session.day)).toEqual(days(11, 5).reverse());
    expect(level.sessions[0].accuracy).toBe(90);
  });

  it('never puts levels together, and starts with the one played last', () => {
    const { levels } = build([play('2026-12-15', { levelId: 'linear', score: 90 }), play('2026-12-16', { score: 50 }), play('2026-12-02', { levelId: 'old' })]);
    expect(levels.map((level) => [level.levelId, level.now.accuracy])).toEqual([['circular', 50], ['linear', 90]]);
  });

  it('marks the day a setting changed', () => {
    const [level] = build([play('2026-12-02', { speed: 70 }), play('2026-12-12', { speed: 70 }), play('2026-12-14', { speed: 110 })]).levels;
    expect(level.settingChanges).toEqual([{ day: '2026-12-14', label: 'Speed', before: '70 px/s', now: '110 px/s' }]);
    expect(level.sessions[0].settings).toContainEqual({ label: 'Speed', value: '110 px/s' });
  });

  it('keeps earlier scoring out of the averages, also of the other measures', () => {
    const [level] = build([play('2026-12-12', { score: 20, metricsVersion: 1 }), play('2026-12-13', { score: 90 })]).levels;
    const wrong = level.measures.find((measure) => measure.id === 'wrongTapRate')!;
    expect(level.now).toMatchObject({ sessions: 1, accuracy: 90 });
    expect(wrong).toMatchObject({ now: 10, better: 'lower', values: [80, 10] });
    expect(level.sessions[1].earlier).toBe(true);
  });

  it('is empty when the game was not played in this period', () => {
    expect(build([play('2026-12-02')]).levels).toEqual([]);
    expect(build([], { gameId: null, games: [] })).toMatchObject({ gameName: null, levels: [], games: [] });
  });
});
