import { describe, expect, it } from 'vitest';
import { evaluateTracingMetrics, generateBeePath } from './bee-path-logic';
import { STOP_IF_UNWELL } from './how-to-play';
import {
  locationMemoryActiveCellsFromLevelId,
  locationMemoryGridSizeFromLevelId,
} from './location-memory-logic';
import { earlierScoringNote, isEarlierScoring, scoringVersion } from './scoring-version';
import { copyCompletedPursuitTrials, pursuitTapAverages } from './session-detail';
import { buildSessionMetrics } from './session-metrics';
import { formatSessionReport } from './session-report';

const WEB_CORRIDOR = 96;

describe('Bee Tracing score', () => {
  const path = generateBeePath('straight', 1000, 700).points;
  const times = path.map((_, index) => index * 16);
  /** Moves the finger straight down from the path. */
  const trace = (offset: (index: number) => number) => path.map((p, index) => ({ x: p.x, y: p.y + offset(index) }));

  it('is high for a careful trace', () => {
    const result = evaluateTracingMetrics(trace(() => 3), path, 24, times, WEB_CORRIDOR);
    expect(result.accuracyPercent).toBe(100);
    expect(result.deviationCount).toBe(0);
  });

  it('drops when a third of the trace is 400 px off the path', () => {
    const result = evaluateTracingMetrics(trace((i) => (i % 30 < 10 ? 400 : 0)), path, 24, times, WEB_CORRIDOR);
    expect(result.accuracyPercent).toBeGreaterThan(55);
    expect(result.accuracyPercent).toBeLessThan(75);
    expect(result.deviationCount).toBeGreaterThan(1);
  });

  it('is lower with a narrow tolerance than with a wide one for the same trace', () => {
    const points = trace((i) => 40 * Math.abs(Math.sin(i / 9)));
    const narrow = evaluateTracingMetrics(points, path, 12, times, WEB_CORRIDOR).accuracyPercent;
    const wide = evaluateTracingMetrics(points, path, 60, times, WEB_CORRIDOR).accuracyPercent;
    expect(wide).toBe(100);
    expect(narrow).toBeLessThan(60);
  });

  it('keeps following every kind of path to the end', () => {
    for (const type of ['straight', 'spiral'] as const) {
      const points = generateBeePath(type, 1000, 700).points;
      const result = evaluateTracingMetrics(points, points, 12, points.map((_, i) => i * 16), WEB_CORRIDOR);
      expect(result.accuracyPercent, type).toBe(100);
    }
  });
});

describe('Location Memory board', () => {
  it('fits the numbers of Practice and Standard', () => {
    for (const level of ['practice', 'standard']) {
      const size = locationMemoryGridSizeFromLevelId(level);
      expect(size * size).toBeGreaterThanOrEqual(locationMemoryActiveCellsFromLevelId(level));
    }
    expect(locationMemoryActiveCellsFromLevelId('practice')).toBe(5);
    expect(locationMemoryActiveCellsFromLevelId('standard')).toBe(9);
  });
});

describe('unanswered questions', () => {
  it('lower the accuracy', () => {
    expect(buildSessionMetrics({ correct: 1, wrongTaps: 0, misses: 0, timeouts: 4, reactionMs: [900] }).accuracy).toBe(20);
  });
});

describe('Pursuit averages', () => {
  const tap = { trialIndex: 0, outcome: 'correct' as const, reactionTimeMs: 800, trackingErrorPx: 20, anticipationRatio: 0.4 };
  const timeout = { trialIndex: 1, outcome: 'timeout' as const, reactionTimeMs: 5000 };

  it('leave out rounds that ran out of time', () => {
    expect(pursuitTapAverages([tap, timeout])).toEqual({ avgTrackingErrorPx: 20, meanAnticipationRatio: 0.4 });
    expect(copyCompletedPursuitTrials([tap, timeout])[1].trackingErrorPx).toBeUndefined();
  });

  it('have no distance when nothing was tapped', () => {
    expect(pursuitTapAverages([timeout]).avgTrackingErrorPx).toBeNull();
  });
});

describe('earlier scoring', () => {
  const at = (gameId: string, metricsVersion: number, recordedAt: string) => ({ gameId, metricsVersion, recordedAt });

  it('marks only old sessions of corrected games', () => {
    expect(isEarlierScoring(at('bee_tracing', 1, ''))).toBe(true);
    expect(isEarlierScoring(at('bee_tracing', scoringVersion('bee_tracing'), ''))).toBe(false);
    expect(isEarlierScoring(at('sorting', 1, ''))).toBe(false);
    expect(isEarlierScoring({ gameId: 'bee_tracing' })).toBe(false);
  });

  it('names the date of the last old session', () => {
    const rows = [
      at('pursuit', 1, '2026-12-01T10:00:00.000Z'),
      at('pursuit', 1, '2026-12-20T10:00:00.000Z'),
      at('pursuit', 2, '2026-12-27T10:00:00.000Z'),
    ];
    expect(earlierScoringNote(rows)).toContain('20 Dec 2026');
    expect(earlierScoringNote(rows.slice(2))).toBeNull();
  });

  it('is shown in the session report', () => {
    const base = {
      id: 'a', sessionNumber: 1, gameId: 'pursuit', levelId: null, deviceTier: null, recordedAt: '2026-12-01T10:00:00.000Z',
      durationSec: 30, correct: 8, wrongTaps: 2, misses: 0, timeouts: 0, accuracy: 80, avgReactionSec: 0.4,
      medianReactionSec: 0.4, reactionMs: [400], stimuliCount: 8, gameName: 'Pursuit',
    };
    expect(formatSessionReport({ ...base, metricsVersion: 1 }).earlierScoring).toBe(true);
    expect(formatSessionReport({ ...base, metricsVersion: 2 }).earlierScoring).toBe(false);
  });
});

it('the safety message names the signs to stop for', () => {
  for (const sign of ['dizziness', 'headache', 'eye pain']) expect(STOP_IF_UNWELL).toContain(sign);
});
