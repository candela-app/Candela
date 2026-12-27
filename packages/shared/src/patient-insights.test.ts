import { describe, expect, it } from 'vitest';
import { buildPatientInsights, measureChange, type InsightSession } from './patient-insights';

const NOW = new Date('2026-12-30T20:00:00.000Z'); // a Wednesday
let id = 0;

/** `daysAgo` at 18:00 UTC, so in the evening. */
function play(daysAgo: number, partial: Partial<InsightSession> & { score?: number } = {}): InsightSession {
  const { score = 80, ...rest } = partial;
  id += 1;
  const at = new Date(NOW.getTime() - daysAgo * 86_400_000);
  at.setUTCHours(18, 0, 0, 0);
  return {
    id: `s${id}`, gameId: 'sorting', levelId: 'uppercase', recordedAt: at.toISOString(), durationSec: 300,
    correct: score, wrongTaps: 100 - score, misses: 0, timeouts: 0, accuracy: score, avgReactionSec: 1, reactionMs: [],
    stimuliCount: 100, gameName: 'Sorting', deviceTier: 'mobile', contrastPercent: 100, metricsVersion: 1, detail: null, ...rest,
  };
}
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

function insights(sessions: InsightSession[], partial: Partial<Parameters<typeof buildPatientInsights>[0]> = {}) {
  const last: Record<string, string> = {};
  for (const row of sessions) if (row.recordedAt > (last[row.gameId] ?? '')) last[row.gameId] = row.recordedAt;
  return buildPatientInsights({
    sessions, days: 30, timeZone: 'UTC', since: '2026-01-01T00:00:00.000Z', now: NOW, lastPlayedAt: last,
    firstPracticeAt: sessions.map((row) => row.recordedAt).sort()[0] ?? null,
    plan: [{ moduleId: 'sorting', levels: ['uppercase'] }], planStartedAt: '2026-01-01T00:00:00.000Z', planChanges: [], ...partial,
  });
}

describe('habits', () => {
  it('counts days, the longest break and the usual time', () => {
    const result = insights([0, 1, 2, 10, 11, 25].map((day) => play(day)));
    expect(result).toMatchObject({ daysPractised: 6, daysCounted: 30, usualMinutes: 5, sessions: { now: 6, before: 0 } });
    expect(result.longestBreak).toEqual({ days: 13, from: '2026-12-06', to: '2026-12-18' });
    expect(result.summary[0]).toBe('Practised on 6 of 30 days, mostly in the evening.');
  });

  it('uses the doctor’s clock for the time of day', () => {
    const rows = range(0, 5).map((day) => play(day));
    expect(insights(rows, { timeZone: 'UTC' }).usualPart).toBe(2);
    expect(insights(rows, { timeZone: 'Asia/Kolkata' }).usualPart).toBe(3); // 23:30
  });

  it('does not count the days before the account, nor compare with them', () => {
    const result = insights([play(1)], { since: '2026-12-26T09:00:00.000Z' });
    expect(result).toMatchObject({ startedOn: '2026-12-26', daysCounted: 5, comparable: false });
  });
});

describe('progress in one game', () => {
  const both = (before: number, now: number, change: Partial<InsightSession> = {}) => [
    ...range(31, 36).map((day) => play(day, { score: before })),
    ...range(1, 6).map((day) => play(day, { score: now, ...change })),
  ];

  it('tells better, lower and steady apart', () => {
    expect(insights(both(70, 85)).progress[0]).toMatchObject({ verdict: 'better', before: { accuracy: 70 }, now: { accuracy: 85 } });
    const lower = insights(both(85, 70));
    expect(lower.progress[0].verdict).toBe('lower');
    expect(lower.checks).toMatchObject([{ id: 'lower', view: 'analytics', gameId: 'sorting', levelId: 'uppercase' }]);
    expect(insights(both(80, 84)).progress[0].verdict).toBe('steady');
    // Shown as 77% and 87%.
    expect(insights(both(77.3, 86.9)).progress[0].verdict).toBe('better');
  });

  it('does not call faster with more mistakes better', () => {
    expect(insights(both(85, 70, { avgReactionSec: 0.6 })).progress[0].verdict).toBe('mixed');
  });

  it('gives no verdict on few sessions', () => {
    expect(insights([play(31, { score: 90 }), play(1, { score: 40 })]).progress[0].verdict).toBe('few');
  });

  it('gives no verdict when the settings changed, and names them', () => {
    const detail = (value: number) => ({ status: 'ok', speedPxPerSec: { value, unit: 'px_per_sec', source: 'configured' } }) as never;
    const rows = both(85, 60).map((row, index) => ({ ...row, detail: detail(index < 6 ? 110 : 180) }));
    expect(insights(rows).progress[0]).toMatchObject({
      verdict: 'settings', changedSettings: [{ label: 'Speed', before: '110 px/s', now: '180 px/s' }],
    });
  });

  it('leaves out scores from before a correction', () => {
    const rows = both(100, 60).map((row, index) => ({ ...row, gameId: 'bee_tracing', levelId: 'straight', metricsVersion: index < 6 ? 1 : 2 }));
    const result = insights(rows);
    expect(result.progress[0]).toMatchObject({ verdict: 'few', before: { sessions: 0 } });
    expect(result.progress[0].points.filter((point) => point.earlier)).toHaveLength(6);
    expect(result.scoringNote).toContain('Some scoring was corrected');
  });
});

describe('measureChange', () => {
  it('knows which direction is good', () => {
    expect(measureChange({ before: 70, now: 85, unit: '%', better: 'higher' })).toBe('better');
    expect(measureChange({ before: 5, now: 20, unit: '%', better: 'lower' })).toBe('worse');
    expect(measureChange({ before: 1.2, now: 0.9, unit: 's', better: 'lower' })).toBe('better');
    expect(measureChange({ before: 1.2, now: 1.1, unit: 's', better: 'lower' })).toBe('same');
    expect(measureChange({ before: null, now: 1, unit: 's', better: 'lower' })).toBeNull();
  });
});

describe('worth checking', () => {
  const ids = (result: ReturnType<typeof insights>) => result.checks.map((check) => check.id);

  it('names a quiet patient, also when the last practice is older than the period', () => {
    expect(insights([play(6)]).checks[0].text).toBe('No practice for 6 days. The last was on 24 Dec.');
    const old = insights([], { days: 7, lastPlayedAt: { sorting: '2026-10-01T10:00:00.000Z' }, firstPracticeAt: '2026-10-01T10:00:00.000Z' });
    expect(old.checks[0].text).toContain('No practice for 90 days');
  });

  it('names games in the plan that were not played', () => {
    const plan = [{ moduleId: 'sorting', levels: [] }, { moduleId: 'pursuit', levels: [] }];
    const result = insights([play(1)], { plan });
    expect(ids(result)).toContain('skipped');
    expect(result.plan).toMatchObject([{ gameId: 'sorting', daysPlayed: 1 }, { gameId: 'pursuit', daysPlayed: 0, lastPlayed: null }]);
    expect(ids(insights([play(1)], { plan, planStartedAt: '2026-12-29T10:00:00.000Z' }))).not.toContain('skipped');
  });

  it('is empty for a patient who practises steadily', () => {
    expect(ids(insights(range(0, 59).map((day) => play(day))))).toEqual([]);
  });
});
