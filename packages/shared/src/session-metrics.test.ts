import { describe, expect, it } from 'vitest';
import { getContrastAdjustedColor } from './clinical-color';
import {
  analyticsQueryRange,
  assertCalendarDayKey,
  assertStrictIanaTimeZone,
  buildGameSessionAnalytics,
  singleGameChartPerformance,
  calendarDayKey,
  chartAccuracy,
  dailyLinePath,
  dailyMetricPlotted,
  inferTherapyModuleId,
  localInclusiveRangeToUtc,
  normalizeNewSessionMetrics,
  padDailyCalendar,
  emptyDailyPlotPoint,
  formatPlotAxisName,
  formatPlotTick,
  formatPlotTooltip,
  plotPointsForScale,
  prepareGameSessionInsert,
  resolveStrictLocalPeriod,
  yValueForDaily,
  payloadFromSessionResult,
  poolSessionsByDate,
  poolSessionsByMonth,
  sessionResultShouldPersist,
  shouldDrawPlotTick,
  zoomInScale,
  zoomOutScale,
  type StoredGameSession,
} from './game-session';
import { reactionStatsFromMs } from './game-logic';
import { buildLevelAnalytics } from './level-analytics';
import { analyticsMetricsForGame, availableAnalyticsMetrics, positiveReactionTime, reactionTimeAvailable } from './session-analytics-copy';
import {
  buildSessionMetrics,
  efficiencyIndex,
  round1,
  sessionAccuracy,
  sessionCountValue,
} from './session-metrics';
import type { SessionResultData } from './types';

function session(partial: Partial<StoredGameSession> & { recordedAt: string; sessionNumber: number }): StoredGameSession {
  return {
    id: partial.id || `id-${partial.sessionNumber}`,
    sessionNumber: partial.sessionNumber,
    gameId: partial.gameId || 'rotatory',
    levelId: partial.levelId ?? null,
    deviceTier: partial.deviceTier ?? 'tablet',
    recordedAt: partial.recordedAt,
    durationSec: partial.durationSec ?? 30,
    correct: partial.correct ?? 8,
    wrongTaps: partial.wrongTaps ?? 1,
    misses: partial.misses ?? 1,
    timeouts: partial.timeouts ?? 0,
    accuracy: partial.accuracy ?? 80,
    avgReactionSec: partial.avgReactionSec ?? 0.5,
    medianReactionSec: partial.medianReactionSec ?? 0.5,
    efficiencyIndex: partial.efficiencyIndex ?? 160,
    reactionMs: partial.reactionMs ?? [400, 500, 600],
    stimuliCount: partial.stimuliCount ?? 10,
    gameName: partial.gameName ?? 'Rotatory Wheel',
    metricsVersion: 1,
  };
}

describe('session metrics', () => {
  it('returns 0 accuracy for an empty session', () => {
    expect(sessionAccuracy(0, 0)).toBe(0);
    const empty = buildSessionMetrics({ correct: 0, reactionMs: [] });
    expect(empty.accuracy).toBe(0);
    expect(empty.avgReactionSec).toBe(0);
    expect(empty.efficiencyIndex).toBe(0);
  });

  it('includes timeouts in the accuracy denominator', () => {
    expect(sessionAccuracy(8, 2)).toBe(80);
    const metrics = buildSessionMetrics({
      correct: 8,
      timeouts: 2,
      reactionMs: [320, 410, 500, 280, 350, 390, 440],
    });
    expect(metrics.accuracy).toBe(80);
    expect(metrics.timeoutRate).toBe(20);
    expect(metrics.avgReactionSec).toBe(0.384);
    expect(metrics.medianReactionSec).toBe(0.39);
    expect(metrics.efficiencyIndex).toBe(208.3);
  });

  it('scores slow-perfect lower than fast-sloppy on efficiency', () => {
    const slow = efficiencyIndex(100, 2);
    const fast = efficiencyIndex(50, 0.4);
    expect(slow).toBe(50);
    expect(fast).toBe(125);
  });

  it('uses even-length median of two middle samples', () => {
    expect(reactionStatsFromMs([100, 200, 300, 400]).medianSec).toBe(0.25);
    expect(reactionStatsFromMs([100, 200, 300]).medianSec).toBe(0.2);
  });

  it('includes misses in accuracy, miss rate, and efficiency', () => {
    const metrics = buildSessionMetrics({
      correct: 8,
      wrongTaps: 1,
      misses: 1,
      reactionMs: [400, 400, 400, 400, 400, 400, 400, 400],
    });
    expect(metrics.accuracy).toBe(80);
    expect(metrics.wrongTapRate).toBe(10);
    expect(metrics.missRate).toBe(10);
    expect(metrics.wrong).toBe(2);
    expect(metrics.efficiencyIndex).toBe(200);
  });

  it('round1 keeps tenth-point gains', () => {
    expect(round1(0.44)).toBe(0.4);
    expect(round1(0.45)).toBe(0.5);
  });

  it('counts Bubble Chase pops as correct hits, not target plus decoy', () => {
    expect(
      sessionCountValue({
        gameName: 'Numeric Bubble Chase',
        stimuliCount: 40,
        correct: 20,
        setMetrics: [{ setIndex: 0, targetValue: '1', distractorValue: '2', outcome: 'correct', reactionTimeMs: 400, wrongClicksCount: 0 }],
      } as SessionResultData),
    ).toBe('20');
  });
});

describe('daily pooling', () => {
  it('weights the daily dot by attempts, not best-of-day', () => {
    const points = poolSessionsByDate([
      session({
        sessionNumber: 1,
        recordedAt: '2026-08-22T10:00:00.000Z',
        correct: 9,
        wrongTaps: 1,
        misses: 0,
        timeouts: 0,
        accuracy: 90,
        durationSec: 20,
        reactionMs: [400, 400, 400, 400, 400, 400, 400, 400, 400],
      }),
      session({
        sessionNumber: 2,
        recordedAt: '2026-08-22T15:00:00.000Z',
        correct: 1,
        wrongTaps: 9,
        misses: 0,
        timeouts: 0,
        accuracy: 10,
        durationSec: 40,
        reactionMs: [200],
      }),
    ]);
    expect(points).toHaveLength(1);
    expect(points[0].sessionCount).toBe(2);
    expect(points[0].pooledAccuracy).toBe(50);
    expect(points[0].bestAccuracy).toBe(90);
    expect(points[0].pooledDurationSec).toBe(30);
    expect(points[0].bestDurationSec).toBe(20);
    expect(points[0].sessions.map((s) => s.sessionNumber)).toEqual([1, 2]);
    expect(yValueForDaily(points[0], 'duration', 'pooled')).toBe(30);
    expect(yValueForDaily(points[0], 'duration', 'best')).toBe(20);
  });

  it('does not give mixed games one accuracy', () => {
    const mixed = singleGameChartPerformance([
      session({ sessionNumber: 1, recordedAt: '2026-08-20T10:00:00.000Z', gameId: 'bee_tracing', accuracy: 80, stimuliCount: 2, correct: 2 }),
      session({ sessionNumber: 2, recordedAt: '2026-08-21T10:00:00.000Z', gameId: 'geoboard', accuracy: 40, correct: 1, wrongTaps: 1 }),
    ]);
    expect(mixed).toEqual({ label: null, value: null });
  });

  it('uses Bee round-weighted path adherence for one game', () => {
    const rows = [
      session({
        sessionNumber: 1,
        recordedAt: '2026-08-20T10:00:00.000Z',
        gameId: 'bee_tracing',
        accuracy: 100,
        stimuliCount: 2,
        correct: 2,
        wrongTaps: 0,
        misses: 0,
        timeouts: 0,
      }),
      session({
        sessionNumber: 2,
        recordedAt: '2026-08-21T10:00:00.000Z',
        gameId: 'bee_tracing',
        accuracy: 50,
        stimuliCount: 1,
        correct: 1,
        wrongTaps: 0,
        misses: 0,
        timeouts: 0,
      }),
    ];
    expect(singleGameChartPerformance(rows)).toEqual({
      label: 'Path adherence',
      value: buildGameSessionAnalytics(rows).totals.avgAccuracy,
    });
    expect(singleGameChartPerformance(rows).value).toBe(83.3);
  });

  it('uses pooled count accuracy for one non-Bee game', () => {
    const rows = [
      session({
        sessionNumber: 1,
        recordedAt: '2026-08-20T10:00:00.000Z',
        gameId: 'rotatory',
        correct: 1,
        wrongTaps: 0,
        misses: 0,
        timeouts: 0,
        accuracy: 100,
      }),
      session({
        sessionNumber: 2,
        recordedAt: '2026-08-21T10:00:00.000Z',
        gameId: 'rotatory',
        correct: 0,
        wrongTaps: 9,
        misses: 0,
        timeouts: 0,
        accuracy: 0,
      }),
    ];
    const performance = singleGameChartPerformance(rows);
    expect(performance.label).toBe('Accuracy');
    expect(performance.value).toBe(buildGameSessionAnalytics(rows).totals.avgAccuracy);
    expect(performance.value).toBe(10);
  });

  it('marks fewer than 5 dates as preliminary', () => {
    const analytics = buildGameSessionAnalytics([
      session({ sessionNumber: 1, recordedAt: '2026-08-20T10:00:00.000Z' }),
      session({ sessionNumber: 2, recordedAt: '2026-08-21T10:00:00.000Z' }),
    ]);
    expect(analytics.preliminary).toBe(true);
    expect(analytics.totals.sessionCount).toBe(2);
  });

  it('pads a 7-day calendar so empty weeks still have ticks', () => {
    const points = padDailyCalendar([], { nowIso: '2026-09-06T12:00:00.000Z' });
    expect(points).toHaveLength(7);
    expect(points[0].date).toBe('2026-08-31');
    expect(points[6].date).toBe('2026-09-06');
    expect(points.every((p) => p.sessionCount === 0)).toBe(true);
  });

  it('keeps earlier played days so the week viewport can scroll', () => {
    const played = { ...emptyDailyPlotPoint('2026-08-20'), sessionCount: 1, pooledAccuracy: 80 };
    const points = padDailyCalendar([played], { nowIso: '2026-09-06T12:00:00.000Z' });
    expect(points[0].date).toBe('2026-08-20');
    expect(points[points.length - 1].date).toBe('2026-09-06');
    expect(points.find((p) => p.date === '2026-08-20')?.sessionCount).toBe(1);
  });

  it('zooms week to month to year and back', () => {
    expect(zoomOutScale('week')).toBe('month');
    expect(zoomOutScale('month')).toBe('year');
    expect(zoomOutScale('year')).toBe('year');
    expect(zoomInScale('year')).toBe('month');
    expect(zoomInScale('month')).toBe('week');
    expect(zoomInScale('week')).toBe('week');
  });

  it('pools a year-scale dot by month', () => {
    const monthly = poolSessionsByMonth([
      session({ sessionNumber: 1, recordedAt: '2026-08-02T10:00:00.000Z', correct: 9, wrongTaps: 1, misses: 0, timeouts: 0, accuracy: 90 }),
      session({ sessionNumber: 2, recordedAt: '2026-08-20T10:00:00.000Z', correct: 1, wrongTaps: 9, misses: 0, timeouts: 0, accuracy: 10 }),
    ]);
    expect(monthly).toHaveLength(1);
    expect(monthly[0].date).toBe('2026-08');
    expect(monthly[0].sessionCount).toBe(2);
    expect(monthly[0].pooledAccuracy).toBe(50);
  });

  it('year scale pads 12 months', () => {
    const points = plotPointsForScale([], [], 'year', { nowIso: '2026-09-06T12:00:00.000Z' });
    expect(points).toHaveLength(12);
    expect(points[0].date).toBe('2025-10');
    expect(points[11].date).toBe('2026-09');
  });

  it('names the axis after the latest month and thins month ticks', () => {
    const week = plotPointsForScale([], [], 'week', { nowIso: '2026-09-06T12:00:00.000Z' });
    const month = plotPointsForScale([], [], 'month', { nowIso: '2026-09-06T12:00:00.000Z' });
    const year = plotPointsForScale([], [], 'year', { nowIso: '2026-09-06T12:00:00.000Z' });
    expect(formatPlotAxisName(week, 'week')).toBe('Date');
    expect(formatPlotAxisName(month, 'month')).toBe('Month (September)');
    expect(formatPlotAxisName(year, 'year')).toBe('2025–2026');
    expect(formatPlotTick('2026-09-06', 'week')).toBe('6 Sep 2026');
    expect(formatPlotTick('2026-09-01', 'month')).toBe('1 Sep 2026');
    expect(formatPlotTick('2026-08', 'year')).toBe('Aug');
    expect(shouldDrawPlotTick('2026-09-01', 'month', 0, 30)).toBe(true);
    expect(shouldDrawPlotTick('2026-09-02', 'month', 1, 30)).toBe(false);
    expect(shouldDrawPlotTick('2026-09-08', 'month', 7, 30)).toBe(true);
    expect(shouldDrawPlotTick('2026-09-06', 'week', 5, 7)).toBe(true);
    expect(formatPlotTooltip('2026-09-06', 'month')).toBe('6 Sep 2026');
    expect(formatPlotTooltip('2026-08', 'year')).toBe('Aug 2026');
  });
});

describe('module inference and contrast', () => {
  it('maps results titles to catalog ids', () => {
    expect(inferTherapyModuleId('Look Pursuit — Linear Bounce')).toBe('computer_vision');
    expect(inferTherapyModuleId('Pursuit — Figure Eight')).toBe('pursuit');
    expect(inferTherapyModuleId('Crowded Search')).toBe('number_search');
    expect(inferTherapyModuleId('Hold the Code')).toBe('pattern_match');
  });

  it('blends stimulus toward background by contrast', () => {
    expect(getContrastAdjustedColor('#FFFFFF', '#000000', 1)).toBe('#ffffff');
    expect(getContrastAdjustedColor('#FFFFFF', '#000000', 0)).toBe('#000000');
    expect(getContrastAdjustedColor('#FFFFFF', '#000000', 0.5)).toBe('#808080');
  });
});

describe('persist gate', () => {
  const finished = {
    patientName: 'T',
    sessionId: 1,
    date: '2026-09-06',
    gameName: 'Rotatory Wheel',
    stimuliCount: 10,
    letterSize: 1,
    speed: '1x',
    durationSec: 30,
    clicksTotal: 10,
    correct: 8,
    wrong: 2,
    accuracy: 80,
    avgReactionSec: 0.5,
    medianReactionSec: 0.5,
    efficiencyIndex: 160,
    wrongTaps: 1,
    misses: 1,
    timeouts: 0,
    wrongTapRate: 10,
    missRate: 10,
    timeoutRate: 0,
    recordedAt: '2026-09-06T12:00:00.000Z',
    endedBy: 'cleared' as const,
  };

  it('saves cleared and timeout plays', () => {
    expect(sessionResultShouldPersist(finished)).toBe(true);
    expect(payloadFromSessionResult(finished)?.gameId).toBe('rotatory');
    expect(payloadFromSessionResult({ ...finished, endedBy: 'timeout' })).not.toBeNull();
    expect(payloadFromSessionResult({ ...finished, endedBy: 'completed' })).not.toBeNull();
  });

  it('does not save abandoned or quit plays', () => {
    expect(sessionResultShouldPersist({ ...finished, endedBy: 'abandoned' })).toBe(false);
    expect(payloadFromSessionResult({ ...finished, endedBy: 'abandoned' })).toBeNull();
    expect(payloadFromSessionResult({ ...finished, abandoned: true })).toBeNull();
  });

  it('infers catalog level ids so analytics can filter by level', () => {
    expect(
      payloadFromSessionResult({
        ...finished,
        gameName: 'Rotatory Wheel (alphabets - uppercase)',
        alphabetVariant: 'uppercase',
        mode: 'alphabets',
      } as typeof finished & { mode: string; alphabetVariant: string })?.levelId,
    ).toBe('uppercase');
    expect(payloadFromSessionResult({ ...finished, gameName: 'Sorting Module (numbers)' })?.levelId).toBe(
      'numbers',
    );
    expect(
      payloadFromSessionResult({
        ...finished,
        gameName: 'Hold the Code',
        stimulusMode: 'compound',
      } as typeof finished & { stimulusMode: string })?.levelId,
    ).toBe('compound');
    expect(payloadFromSessionResult({ ...finished, gameName: 'Color Discriminant Bubble Chase' })?.levelId).toBe(
      'colors',
    );
  });
});

describe('phase 1 chart accuracy', () => {
  it('does not blend different games into one dot', () => {
    const points = poolSessionsByDate([
      session({ sessionNumber: 1, recordedAt: '2026-08-22T10:00:00.000Z', gameId: 'rotatory' }),
      session({ sessionNumber: 2, recordedAt: '2026-08-22T12:00:00.000Z', gameId: 'sorting' }),
    ]);
    expect(points).toEqual([]);
    expect(
      buildGameSessionAnalytics([
        session({ sessionNumber: 1, recordedAt: '2026-08-22T10:00:00.000Z', gameId: 'rotatory' }),
        session({ sessionNumber: 2, recordedAt: '2026-08-22T12:00:00.000Z', gameId: 'sorting' }),
      ]).daily,
    ).toEqual([]);
  });

  it('still pools two levels of one game', () => {
    const points = poolSessionsByDate([
      session({ sessionNumber: 1, recordedAt: '2026-08-22T10:00:00.000Z', levelId: 'uppercase', correct: 9, wrongTaps: 1, misses: 0, timeouts: 0 }),
      session({ sessionNumber: 2, recordedAt: '2026-08-22T12:00:00.000Z', levelId: 'numbers', correct: 1, wrongTaps: 1, misses: 0, timeouts: 0 }),
    ]);
    expect(points).toHaveLength(1);
    expect(points[0].pooledAccuracy).toBe(83.3);
  });

  it('uses count-derived accuracy for non-Bee best and pooled dots', () => {
    const row = session({
      sessionNumber: 1,
      recordedAt: '2026-08-22T10:00:00.000Z',
      correct: 8,
      wrongTaps: 2,
      misses: 0,
      timeouts: 0,
      accuracy: 10,
    });
    expect(chartAccuracy(row)).toBe(80);
    const points = poolSessionsByDate([row]);
    expect(points[0].pooledAccuracy).toBe(80);
    expect(points[0].bestAccuracy).toBe(80);
    expect(yValueForDaily(points[0], 'accuracy', 'best')).toBe(80);
  });

  it('keeps Bee path adherence and weights rounds only when the counts agree', () => {
    const agreed = session({
      sessionNumber: 1,
      gameId: 'bee_tracing',
      recordedAt: '2026-08-22T10:00:00.000Z',
      correct: 3,
      stimuliCount: 3,
      misses: 12,
      wrongTaps: 0,
      timeouts: 0,
      accuracy: 85,
      reactionMs: [400, 400, 400],
    });
    const mismatched = session({
      sessionNumber: 2,
      gameId: 'bee_tracing',
      recordedAt: '2026-08-22T15:00:00.000Z',
      correct: 3,
      stimuliCount: 10,
      misses: 12,
      wrongTaps: 0,
      timeouts: 0,
      accuracy: 95,
      reactionMs: [400],
    });
    expect(poolSessionsByDate([agreed])[0].pooledAccuracy).toBe(85);
    expect(poolSessionsByDate([agreed])[0].bestAccuracy).toBe(85);
    const mixed = poolSessionsByDate([agreed, mismatched]);
    expect(mixed[0].pooledAccuracy).toBe(87.5);
    expect(mixed[0].bestAccuracy).toBe(95);
  });

  it('drops invalid reaction samples and omits a zero efficiency score', () => {
    const stats = reactionStatsFromMs([100, Number.NaN, Number.POSITIVE_INFINITY, -5, 300]);
    expect(stats.count).toBe(2);
    expect(stats.avgSec).toBe(0.2);
    const row = session({
      sessionNumber: 1,
      recordedAt: '2026-08-22T10:00:00.000Z',
      reactionMs: [],
      avgReactionSec: 0,
      correct: 1,
      wrongTaps: 0,
      misses: 0,
      timeouts: 0,
      accuracy: 100,
    });
    expect(poolSessionsByDate([row])[0].pooledEfficiency).toBe(0);
    const shown = availableAnalyticsMetrics('rotatory', [row]).map((metric) => metric.id);
    expect(shown).not.toContain('reaction');
    expect(shown).not.toContain('efficiency');
  });

  it('uses the persisted mean when the sample list is missing or empty', () => {
    const row = session({
      sessionNumber: 1,
      recordedAt: '2026-08-22T10:00:00.000Z',
      reactionMs: [],
      avgReactionSec: 0.4,
      correct: 8,
      wrongTaps: 2,
      misses: 0,
      timeouts: 0,
      accuracy: 10,
    });
    const point = poolSessionsByDate([row])[0];
    expect(point.pooledAvgReactionSec).toBe(0.4);
    expect(point.bestAvgReactionSec).toBe(0.4);
    expect(point.pooledEfficiency).toBe(200);
    expect(point.bestEfficiency).toBe(200);
    expect(reactionTimeAvailable(row)).toBe(true);
    expect(positiveReactionTime(row)).toBe(true);
    expect(buildGameSessionAnalytics([row]).totals.avgReactionSec).toBe(0.4);
    expect(buildGameSessionAnalytics([row]).totals.efficiency).toBe(200);
  });

  it('does not derive time or efficiency from a stored mean when every sample is invalid', () => {
    const row = session({
      sessionNumber: 1,
      recordedAt: '2026-08-22T10:00:00.000Z',
      reactionMs: [Number.NaN, Number.POSITIVE_INFINITY, -5],
      avgReactionSec: 0.4,
      correct: 8,
      wrongTaps: 2,
      misses: 0,
      timeouts: 0,
      accuracy: 10,
    });
    const point = poolSessionsByDate([row])[0];
    expect(point.pooledAvgReactionSec).toBe(0);
    expect(point.bestAvgReactionSec).toBe(0);
    expect(point.pooledEfficiency).toBe(0);
    expect(point.bestEfficiency).toBe(0);
    expect(point.sessions[0].avgReactionSec).toBe(0);
    expect(point.sessions[0].efficiencyIndex).toBe(0);
    expect(reactionTimeAvailable(row)).toBe(false);
    expect(positiveReactionTime(row)).toBe(false);
    const shown = availableAnalyticsMetrics('rotatory', [row]).map((metric) => metric.id);
    expect(shown).not.toContain('reaction');
    expect(shown).not.toContain('efficiency');
    expect(buildGameSessionAnalytics([row]).totals.avgReactionSec).toBeNull();
    expect(buildGameSessionAnalytics([row]).totals.efficiency).toBeNull();
  });

  it('keeps an invalid sitting from changing a valid sitting on the same day', () => {
    const valid = session({
      sessionNumber: 1,
      recordedAt: '2026-08-22T10:00:00.000Z',
      reactionMs: [400],
      avgReactionSec: 0.4,
      correct: 8,
      wrongTaps: 2,
      misses: 0,
      timeouts: 0,
      accuracy: 10,
    });
    const invalid = session({
      sessionNumber: 2,
      recordedAt: '2026-08-22T12:00:00.000Z',
      reactionMs: [Number.NaN, -5],
      avgReactionSec: 0.1,
      correct: 0,
      wrongTaps: 0,
      misses: 0,
      timeouts: 0,
      accuracy: 99,
    });
    const alone = poolSessionsByDate([valid])[0];
    const mixed = poolSessionsByDate([valid, invalid])[0];
    expect(mixed.pooledAvgReactionSec).toBe(alone.pooledAvgReactionSec);
    expect(mixed.bestAvgReactionSec).toBe(alone.bestAvgReactionSec);
    expect(mixed.pooledEfficiency).toBe(alone.pooledEfficiency);
    expect(mixed.bestEfficiency).toBe(alone.bestEfficiency);
    expect(mixed.bestAvgReactionSec).toBe(0.4);
    expect(mixed.sessions.find((item) => item.sessionNumber === 2)?.avgReactionSec).toBe(0);
    expect(mixed.sessions.find((item) => item.sessionNumber === 2)?.efficiencyIndex).toBe(0);
    const totals = buildGameSessionAnalytics([valid, invalid]).totals;
    const aloneTotals = buildGameSessionAnalytics([valid]).totals;
    expect(totals.avgReactionSec).toBe(aloneTotals.avgReactionSec);
    expect(totals.efficiency).toBe(aloneTotals.efficiency);

    const rejectedDay = session({
      sessionNumber: 3,
      recordedAt: '2026-08-23T10:00:00.000Z',
      reactionMs: [Number.NaN],
      avgReactionSec: 0.2,
      correct: 1,
      wrongTaps: 0,
      misses: 0,
      timeouts: 0,
    });
    const points = poolSessionsByDate([valid, rejectedDay]);
    expect(points[1].pooledEfficiency).toBe(0);
    expect(dailyMetricPlotted(points[0], 'efficiency', 'pooled')).toBe(true);
    expect(dailyMetricPlotted(points[1], 'efficiency', 'pooled')).toBe(false);
    expect(dailyMetricPlotted(points[1], 'efficiency', 'best')).toBe(false);
    const path = dailyLinePath(points, (index) => index, (value) => value, 'efficiency', 'pooled');
    expect(path).toBe('M 0.0 200.0');
    expect(availableAnalyticsMetrics('rotatory', [valid, rejectedDay]).map((metric) => metric.id)).toContain('efficiency');
  });
});

describe('phase 1 calendar', () => {
  it('buckets an instant with an IANA zone', () => {
    expect(calendarDayKey('2026-09-06T19:30:00.000Z', 'Asia/Kolkata')).toBe('2026-09-07');
    expect(calendarDayKey('2026-09-06T19:30:00.000Z', 'UTC')).toBe('2026-09-06');
    expect(() => calendarDayKey('2026-09-06T19:30:00.000Z', 'Not/AZone')).toThrow(/IANA/);
  });

  it('converts an inclusive local day to a half-open UTC interval', () => {
    expect(localInclusiveRangeToUtc('2026-09-06', '2026-09-06', 'Asia/Kolkata')).toEqual({
      start: '2026-09-05T18:30:00.000Z',
      endExclusive: '2026-09-06T18:30:00.000Z',
    });
    expect(analyticsQueryRange('2026-09-06', '2026-09-06', 'UTC')).toEqual({
      from: '2026-09-06T00:00:00.000Z',
      to: '2026-09-07T00:00:00.000Z',
    });
  });
});

describe('phase 1 metric catalog', () => {
  it('gives Bee only the scores stored on the session row', () => {
    const ids = analyticsMetricsForGame('bee_tracing').map((metric) => metric.id);
    expect(ids).toEqual(['accuracy', 'reaction', 'efficiency', 'duration']);
    const text = analyticsMetricsForGame('bee_tracing').map((metric) => `${metric.label} ${metric.meaning}`).join(' ');
    expect(text).toContain('Path adherence');
    expect(text).toContain('Time to first grab');
    expect(text.toLowerCase()).not.toContain('index of performance');
    expect(analyticsMetricsForGame('')).toEqual([]);
  });
});

describe('phase 1 insert normalization', () => {
  it('recomputes non-Bee accuracy and keeps Bee path adherence', () => {
    const nonBee = normalizeNewSessionMetrics({
      gameId: 'rotatory',
      correct: 8,
      wrongTaps: 2,
      misses: 0,
      timeouts: 0,
      accuracy: 10,
      reactionMs: [400, Number.NaN, -20],
    });
    expect(nonBee.ok).toBe(true);
    if (!nonBee.ok) return;
    expect(nonBee.metrics.accuracy).toBe(80);
    expect(nonBee.metrics.reactionMs).toEqual([400]);
    expect(nonBee.metrics.efficiencyIndex).toBe(200);

    const bee = normalizeNewSessionMetrics({
      gameId: 'bee_tracing',
      correct: 3,
      wrongTaps: 0,
      misses: 12,
      timeouts: 0,
      accuracy: 85,
      reactionMs: [500],
    });
    expect(bee.ok).toBe(true);
    if (!bee.ok) return;
    expect(bee.metrics.accuracy).toBe(85);
    expect(bee.metrics.efficiencyIndex).toBe(170);

    const rejected = normalizeNewSessionMetrics({
      gameId: 'bee_tracing',
      correct: 3,
      wrongTaps: 0,
      misses: 0,
      timeouts: 0,
      accuracy: 140,
      reactionMs: [],
    });
    expect(rejected.ok).toBe(false);
  });

  it('returns the original stored row on retry without recomputing metrics', () => {
    const stored = { id: 'row-1', accuracy: 10, efficiencyIndex: 4, avgReactionSec: 9 };
    const plan = prepareGameSessionInsert(stored, {
      gameId: 'rotatory',
      correct: 8,
      wrongTaps: 2,
      misses: 0,
      timeouts: 0,
      accuracy: 99,
      reactionMs: [400],
    });
    expect(plan.kind).toBe('existing');
    if (plan.kind !== 'existing') return;
    expect(plan.record).toBe(stored);
    expect(plan.record.accuracy).toBe(10);
    expect(plan.record.efficiencyIndex).toBe(4);
  });
});

describe('strict local period and chart calculation preservation', () => {
  it('validates strict IANA zones, calendar dates, and inverted ranges', () => {
    expect(assertStrictIanaTimeZone()).toBe('UTC');
    expect(assertStrictIanaTimeZone('  ')).toBe('UTC');
    expect(assertStrictIanaTimeZone('Asia/Kolkata')).toBe('Asia/Kolkata');
    expect(() => assertStrictIanaTimeZone('+05:30')).toThrow(/IANA/);
    expect(() => assertStrictIanaTimeZone('-04:00')).toThrow(/IANA/);
    expect(() => assertStrictIanaTimeZone('Mars/Olympus')).toThrow(/IANA/);

    expect(assertCalendarDayKey('2026-11-28')).toBe('2026-11-28');
    expect(() => assertCalendarDayKey('2026-02-31')).toThrow(/Invalid calendar date/);
    expect(() => assertCalendarDayKey('2026-13-01')).toThrow(/Invalid calendar date/);
    expect(() => assertCalendarDayKey('2026-2-5')).toThrow(/Invalid calendar date/);

    expect(() =>
      resolveStrictLocalPeriod({ from: '2026-11-28', to: '2026-10-30', timeZone: 'Asia/Kolkata' }),
    ).toThrow(/from must be on or before to/);
    expect(() => resolveStrictLocalPeriod({ from: '2026-11-01', timeZone: 'UTC' })).toThrow(
      /required together/,
    );
  });

  it('defaults omitted dates to Last 30 days in supplied zone or UTC and handles DST transitions', () => {
    const fixedNow = new Date('2026-11-28T20:00:00.000Z'); // 2026-11-29 01:30 in Asia/Kolkata
    const istDefault = resolveStrictLocalPeriod({ timeZone: 'Asia/Kolkata', now: fixedNow });
    expect(istDefault.from).toBe('2026-10-31');
    expect(istDefault.to).toBe('2026-11-29');
    expect(istDefault.startInclusive).toBe('2026-10-30T18:30:00.000Z');
    expect(istDefault.endExclusive).toBe('2026-11-29T18:30:00.000Z');

    const utcDefault = resolveStrictLocalPeriod({ now: fixedNow });
    expect(utcDefault.timeZone).toBe('UTC');
    expect(utcDefault.from).toBe('2026-10-30');
    expect(utcDefault.to).toBe('2026-11-28');

    // Spring-forward 2026-03-08 in America/New_York (23-hour day)
    const spring = resolveStrictLocalPeriod({
      from: '2026-03-08',
      to: '2026-03-08',
      timeZone: 'America/New_York',
    });
    expect(
      (new Date(spring.endExclusive).getTime() - new Date(spring.startInclusive).getTime()) / 3600000,
    ).toBe(23);

    // Fall-back 2026-11-01 in America/New_York (25-hour day)
    const fall = resolveStrictLocalPeriod({
      from: '2026-11-01',
      to: '2026-11-01',
      timeZone: 'America/New_York',
    });
    expect(
      (new Date(fall.endExclusive).getTime() - new Date(fall.startInclusive).getTime()) / 3600000,
    ).toBe(25);
  });

  it('preserves identical chart, metric availability, and level performance outputs when detail is omitted and reactionMs is kept', () => {
    const withDetail: StoredGameSession[] = [
      {
        id: 's1',
        sessionNumber: 1,
        gameId: 'rotatory',
        levelId: 'uppercase',
        deviceTier: 'tablet',
        recordedAt: '2026-11-10T10:00:00.000Z',
        durationSec: 45,
        correct: 8,
        wrongTaps: 2,
        misses: 0,
        timeouts: 0,
        accuracy: 80,
        avgReactionSec: 0.55,
        medianReactionSec: 0.52,
        efficiencyIndex: 145.5,
        reactionMs: [500, 600],
        stimuliCount: 10,
        gameName: 'Rotatory Wheel',
        metricsVersion: 1,
        detail: { version: 1, gameId: 'rotatory', levelId: 'uppercase' } as StoredGameSession['detail'],
        detailVersion: 1,
      },
      {
        id: 's2',
        sessionNumber: 2,
        gameId: 'rotatory',
        levelId: 'uppercase',
        deviceTier: 'tablet',
        recordedAt: '2026-11-10T14:00:00.000Z',
        durationSec: 40,
        correct: 9,
        wrongTaps: 1,
        misses: 0,
        timeouts: 0,
        accuracy: 90,
        avgReactionSec: 0.4,
        medianReactionSec: 0.4,
        efficiencyIndex: 225,
        reactionMs: [380, 420],
        stimuliCount: 10,
        gameName: 'Rotatory Wheel',
        metricsVersion: 1,
        detail: { version: 1, gameId: 'rotatory', levelId: 'uppercase' } as StoredGameSession['detail'],
        detailVersion: 1,
      },
    ];
    const withoutDetail = withDetail.map((row) => ({
      ...row,
      detail: null,
      detailVersion: null,
    }));

    expect(availableAnalyticsMetrics('rotatory', withoutDetail)).toEqual(
      availableAnalyticsMetrics('rotatory', withDetail),
    );
    const analyticsFull = buildGameSessionAnalytics(withDetail, { timeZone: 'Asia/Kolkata' });
    const analyticsLite = buildGameSessionAnalytics(withoutDetail, { timeZone: 'Asia/Kolkata' });
    expect(analyticsLite.daily).toEqual(analyticsFull.daily);
    expect(analyticsLite.totals).toEqual(analyticsFull.totals);
    expect(analyticsLite.preliminary).toBe(analyticsFull.preliminary);

    const levelFull = buildLevelAnalytics({
      gameId: 'rotatory',
      levelId: 'uppercase',
      timeZone: 'Asia/Kolkata',
      rows: withDetail,
    });
    const levelLite = buildLevelAnalytics({
      gameId: 'rotatory',
      levelId: 'uppercase',
      timeZone: 'Asia/Kolkata',
      rows: withoutDetail,
    });
    expect(levelFull.status).toBe('ok');
    expect(levelLite.status).toBe('ok');
    if (levelFull.status === 'ok' && levelLite.status === 'ok') {
      expect(levelLite.sessionCount).toBe(levelFull.sessionCount);
      expect(levelLite.performanceValue).toBe(levelFull.performanceValue);
      expect(levelLite.reactionMeanSec).toBe(levelFull.reactionMeanSec);
      expect(levelLite.daily).toEqual(levelFull.daily);
    }
  });
});
