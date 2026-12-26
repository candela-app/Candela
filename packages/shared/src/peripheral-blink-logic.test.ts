import { describe, expect, it } from 'vitest';
import {
  BLINK_LADDER_MS,
  BLINK_REPEAT_OFF_MS,
  BLINK_REPEAT_ON_MS,
  advanceBlinkLadder,
  blinkIsLit,
  blinkTotalMs,
  blinksShownAt,
  buildBlinkSchedule,
  buildTriangleGrid,
  centerMarkPoint,
  latestPeripheralStyleOnly,
  peripheralBlinkGameName,
  pickBlinkCell,
  resolveBlinkField,
  startBlinkLadder,
  summarizeBlinkTrials,
  tapHitsBlink,
  zoneAt,
  type BlinkField,
  type PeripheralBlinkSessionResultData,
} from './peripheral-blink-logic';
import { pediatricOnlyModuleIds, MODULE_LEVELS } from './game-registry';
import { payloadFromSessionResult, prepareGameSessionInsert } from './game-session';
import * as phone from './rn';
import { formatDoctorDetail, peripheralBlinkSpots, recordedContextMatches, sanitizeSessionDetail } from './session-detail';
import { buildSessionMetrics } from './session-metrics';

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

const SCREENS = [
  { width: 667, height: 375, side: 66 },
  { width: 844, height: 390, side: 56 },
  { width: 1180, height: 820, side: 88 },
  { width: 1920, height: 1080, side: 108 },
];

describe('three screen zones', () => {
  it.each(SCREENS)('keeps every whole triangle inside the chosen zone on $width x $height', ({ width, height, side }) => {
    for (const field of ['left', 'center', 'right', 'both'] as BlinkField[]) {
      const mark = centerMarkPoint(field, 'middle', width, height);
      const cells = buildTriangleGrid({ width, height, side, field, mark });
      expect(cells.length).toBeGreaterThan(6);
      for (const cell of cells) {
        expect(zoneAt(cell.cx - side / 2, width)).toBe(cell.zone);
        expect(zoneAt(cell.cx + side / 2, width)).toBe(cell.zone);
        expect(cell.cy).toBeGreaterThan(0);
        expect(cell.cy).toBeLessThan(height);
      }
      const zones = new Set(cells.map((cell) => cell.zone));
      expect(Array.from(zones).sort()).toEqual(field === 'both' ? ['left', 'right'] : [field]);
      expect(new Set(cells.map((cell) => cell.ring)).size).toBe(3);
      expect(cells.every((cell) => cell.distance >= side * 1.15)).toBe(true);
    }
  });

  it('reaches farther out when the center mark moves to the far side', () => {
    const reach = (place: 'middle' | 'opposite') => {
      const mark = centerMarkPoint('left', place, 844, 390);
      return Math.max(...buildTriangleGrid({ width: 844, height: 390, side: 66, field: 'left', mark }).map((c) => c.distance));
    };
    expect(reach('opposite') / reach('middle')).toBeGreaterThan(1.6);
  });

  it('returns nothing when no triangle fits', () => {
    expect(buildTriangleGrid({ width: 200, height: 120, side: 110, field: 'left', mark: { x: 100, y: 60 } })).toEqual([]);
  });

  it('keeps old assignments working', () => {
    expect(['left', 'right', 'both', 'center', 'other', null].map(resolveBlinkField)).toEqual([
      'left', 'right', 'both', 'center', 'both', 'both',
    ]);
  });
});

describe('round order', () => {
  it('gives every side and distance an equal share', () => {
    const rounds = buildBlinkSchedule({ field: 'both', difficulty: 'standard', rounds: 30, random: seeded(7) });
    const blinks = rounds.filter((round) => round.kind === 'blink');
    expect(blinks).toHaveLength(30);
    const counts = new Map<string, number>();
    for (const round of blinks) counts.set(`${round.zone}-${round.ring}`, (counts.get(`${round.zone}-${round.ring}`) ?? 0) + 1);
    expect(Array.from(counts.values())).toEqual([5, 5, 5, 5, 5, 5]);
  });

  it('adds no-blink rounds and center checks, never first and never together', () => {
    for (let seed = 1; seed < 40; seed += 1) {
      const rounds = buildBlinkSchedule({ field: 'left', difficulty: 'gentle', rounds: 20, random: seeded(seed) });
      expect(rounds[0].kind).toBe('blink');
      expect(rounds.filter((round) => round.kind === 'catch')).toHaveLength(2);
      expect(rounds.filter((round) => round.kind === 'center_check')).toHaveLength(3);
      rounds.forEach((round, i) => {
        if (i > 0 && round.kind !== 'blink') expect(rounds[i - 1].kind).toBe('blink');
        expect(round.waitMs).toBeGreaterThanOrEqual(1000);
      });
    }
  });

  it('does not blink the same triangle twice in a row', () => {
    const mark = centerMarkPoint('left', 'middle', 1180, 820);
    const cells = buildTriangleGrid({ width: 1180, height: 820, side: 88, field: 'left', mark });
    const first = pickBlinkCell(cells, { zone: 'left', ring: 'near' }, null, () => 0);
    const second = pickBlinkCell(cells, { zone: 'left', ring: 'near' }, first!.id, () => 0);
    expect(second!.id).not.toBe(first!.id);
    expect(second!.ring).toBe('near');
  });
});

describe('blink timing', () => {
  it('never flashes more than three times in any second', () => {
    expect(1000 / (BLINK_REPEAT_ON_MS + BLINK_REPEAT_OFF_MS)).toBeLessThanOrEqual(3);
    let starts = 0;
    let lit = false;
    for (let ms = 0; ms < 3000; ms += 1) {
      const next = blinkIsLit(ms, BLINK_REPEAT_ON_MS, 3);
      if (next && !lit) starts += 1;
      lit = next;
    }
    expect(starts).toBe(3);
    expect(blinkTotalMs(BLINK_REPEAT_ON_MS, 3)).toBe(1250);
  });

  it('keeps blinking until tapped, never more than twice a second, and counts each blink', () => {
    for (const blinkMs of [...BLINK_LADDER_MS, 500]) {
      const starts: number[] = [];
      let lit = false;
      for (let ms = 0; ms < 60000; ms += 1) {
        const next = blinkIsLit(ms, blinkMs, Infinity);
        if (next && !lit) {
          starts.push(ms);
          expect(blinksShownAt(ms, blinkMs, Infinity)).toBe(starts.length);
        }
        lit = next;
      }
      expect(starts.length).toBeGreaterThan(50);
      expect(starts.slice(1).every((start, i) => start - starts[i] >= 500)).toBe(true);
    }
    expect(blinkTotalMs(250, Infinity)).toBe(Infinity);
    expect(blinksShownAt(9000, 500, 1)).toBe(1);
    expect(blinksShownAt(9000, 250, 3)).toBe(3);
  });

  it('gets shorter after two hits and longer after a miss, within limits', () => {
    let ladder = startBlinkLadder();
    ladder = advanceBlinkLadder(ladder, true);
    expect(ladder.index).toBe(1);
    ladder = advanceBlinkLadder(ladder, true);
    expect(ladder.index).toBe(2);
    ladder = advanceBlinkLadder(ladder, false);
    expect(ladder.index).toBe(1);
    for (let i = 0; i < 50; i += 1) ladder = advanceBlinkLadder(ladder, true);
    expect(ladder.index).toBe(BLINK_LADDER_MS.length - 1);
    for (let i = 0; i < 50; i += 1) ladder = advanceBlinkLadder(ladder, false);
    expect(ladder.index).toBe(0);
  });
});

describe('results', () => {
  it('accepts the triangle and its touching neighbor, not a farther one', () => {
    const cell = { cx: 100, cy: 100 };
    expect(tapHitsBlink({ x: 100, y: 158 }, cell, 100)).toBe(true);
    expect(tapHitsBlink({ x: 200, y: 100 }, cell, 100)).toBe(false);
  });

  it('reports the shortest length only with enough rounds behind it', () => {
    const row = (blinkMs: number, outcome: 'correct' | 'timeout') => ({ zone: 'left' as const, ring: 'far' as const, blinkMs, outcome });
    const summary = summarizeBlinkTrials([
      row(100, 'correct'), row(100, 'correct'),
      row(250, 'correct'), row(250, 'correct'), row(250, 'timeout'),
      row(450, 'correct'), row(450, 'correct'), row(450, 'correct'),
    ]);
    expect(summary.shortestReliableMs).toBe(250);
    expect(summary.spots).toEqual([{ zone: 'left', ring: 'far', shown: 8, caught: 7 }]);
  });
});

function result(field: BlinkField, rounds = 40): PeripheralBlinkSessionResultData {
  const zone = field === 'both' ? ('left' as const) : field;
  const trials = Array.from({ length: rounds }, (_, i) => ({
    round: i + 1,
    zone,
    ring: (['near', 'middle', 'far'] as const)[i % 3],
    blinkMs: 250,
    blinksShown: 1,
    wrongTaps: 0,
    outcome: i % 4 === 0 ? ('timeout' as const) : ('correct' as const),
    reactionMs: i % 4 === 0 ? null : 640 + i,
    tapOffset: i % 4 === 0 ? null : 0.21,
    atMs: i * 3000,
  }));
  const correct = trials.filter((trial) => trial.outcome === 'correct').length;
  return {
    patientName: 'Test',
    sessionId: 1,
    date: '25/12/2026',
    gameName: peripheralBlinkGameName(field),
    levelId: field,
    stimuliCount: rounds,
    letterSize: 0,
    speed: 'Standard',
    durationSec: 120,
    clicksTotal: correct,
    correct,
    ...buildSessionMetrics({ correct, misses: 2, timeouts: rounds - correct, reactionMs: trials.flatMap((t) => t.reactionMs ?? []) }),
    endedBy: 'cleared',
    peripheralStyle: 'blink',
    peripheralField: field,
    difficulty: 'standard',
    deviceTier: 'tablet',
    triangleSidePx: 88,
    triangleCount: 60,
    markPlace: 'middle',
    blinkSound: true,
    untilTapped: false,
    outlinesHidden: false,
    centerChecksShown: 5,
    centerChecksPassed: 4,
    noBlinkRounds: 3,
    falseTaps: 2,
    shortestReliableMs: 250,
    trials,
  };
}

describe('saving', () => {
  it.each(['left', 'center', 'right', 'both'] as BlinkField[])('saves a %s session with its level and full detail', (field) => {
    const prepared = prepareGameSessionInsert(payloadFromSessionResult(result(field))!);
    const row = JSON.parse(JSON.stringify(prepared));
    const text = JSON.stringify(row);
    expect(text).toContain('"peripheral_view"');
    const detail = sanitizeSessionDetail('peripheral_view', findDetail(row));
    expect(detail?.status).toBe('ok');
    if (detail?.status !== 'ok' || detail.gameId !== 'peripheral_view') return;
    expect(detail.context.levelId).toBe(field);
    expect(detail.peripheralField).toBe(field);
    expect(detail.trials).toHaveLength(40);
    expect(detail.notices).toEqual([]);
    expect(sanitizeSessionDetail('peripheral_view', detail)).toEqual(detail);
    expect(peripheralBlinkSpots(detail).reduce((sum, spot) => sum + spot.shown, 0)).toBe(40);
    const lines = formatDoctorDetail(detail);
    expect(lines).toContainEqual({ label: 'Center checks passed', value: '4 of 5' });
    expect(lines).toContainEqual({ label: 'Shortest blink caught reliably', value: '250 ms' });
  });

  it('saves how many blinks came before each tap', () => {
    const base = result('left', 6);
    const data: PeripheralBlinkSessionResultData = {
      ...base,
      untilTapped: true,
      outlinesHidden: true,
      shortestReliableMs: null,
      trials: base.trials.map((trial, i) => ({
        ...trial, outcome: 'correct' as const, reactionMs: 700, blinksShown: i + 1, wrongTaps: i === 5 ? 2 : 0,
      })),
    };
    const saved = findDetail(prepareGameSessionInsert(payloadFromSessionResult(data)!));
    const detail = sanitizeSessionDetail('peripheral_view', JSON.parse(JSON.stringify(saved)))!;
    if (detail.status !== 'ok' || detail.gameId !== 'peripheral_view') throw new Error('not saved');
    expect(detail.notices).toEqual([]);
    expect(detail.trials?.map((trial) => trial.blinksShown?.value)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(detail.trials?.[5].wrongTaps?.value).toBe(2);
    expect(peripheralBlinkSpots(detail).map((spot) => spot.avgBlinks)).toEqual([2.5, 3.5, 4.5]);
    const lines = formatDoctorDetail(detail);
    expect(lines).toContainEqual({ label: 'Average blinks before the tap', value: '3.5' });
    expect(lines).toContainEqual({ label: 'Blinks before each tap, in order', value: '1, 2, 3, 4, 5, 6' });
    const fixed = sanitizeSessionDetail('peripheral_view', findDetail(prepareGameSessionInsert(payloadFromSessionResult(base)!)))!;
    expect(recordedContextMatches(detail, detail, 'peripheral.outcome')).toBe(true);
    expect(recordedContextMatches(detail, fixed, 'peripheral.outcome')).toBe(false);
  });

  it('never treats a letter session and a blink session as the same setup', () => {
    const letters = sanitizeSessionDetail('peripheral_view', {
      detailVersion: 1,
      gameId: 'peripheral_view',
      peripheralField: 'left',
      bubbleType: 'solid',
      targetTimeoutSec: 0,
      context: { deviceTier: 'tablet', levelId: 'left' },
      trials: [{ outcome: 'correct', reactionMs: 500 }],
    })!;
    const blink = sanitizeSessionDetail('peripheral_view', findDetail(prepareGameSessionInsert(payloadFromSessionResult(result('left'))!)))!;
    expect(recordedContextMatches(letters, letters, 'peripheral.outcome')).toBe(true);
    expect(recordedContextMatches(blink, blink, 'peripheral.outcome')).toBe(true);
    expect(recordedContextMatches(letters, blink, 'peripheral.outcome')).toBe(false);
    expect(peripheralBlinkSpots(letters)).toEqual([]);
  });

  it('does not match sessions with and without the blink sound', () => {
    const detailOf = (blinkSound: boolean) =>
      sanitizeSessionDetail(
        'peripheral_view',
        findDetail(prepareGameSessionInsert(payloadFromSessionResult({ ...result('left'), blinkSound })!)),
      )!;
    expect(recordedContextMatches(detailOf(true), detailOf(true), 'peripheral.outcome')).toBe(true);
    expect(recordedContextMatches(detailOf(true), detailOf(false), 'peripheral.outcome')).toBe(false);
    expect(formatDoctorDetail(detailOf(true))).toContainEqual({ label: 'Blink sound', value: 'On' });
    expect(formatDoctorDetail(detailOf(false))).toContainEqual({ label: 'Blink sound', value: 'Off' });
  });

  it('charts only the version played most recently and leaves other games alone', () => {
    const rows = [
      { gameId: 'peripheral_view', recordedAt: '2026-12-01', gameName: 'Peripheral View (Left)' },
      { gameId: 'peripheral_view', recordedAt: '2026-12-20', gameName: peripheralBlinkGameName('left') },
      { gameId: 'peripheral_view', recordedAt: '2026-12-10', detail: { peripheralStyle: 'blink' } },
      { gameId: 'rotatory', recordedAt: '2026-12-02', gameName: 'Rotatory' },
    ];
    expect(latestPeripheralStyleOnly(rows)).toEqual([rows[1], rows[2], rows[3]]);
  });
});

describe('lists', () => {
  it('counts a game shared by both groups once, as standard', () => {
    expect(Array.from(pediatricOnlyModuleIds())).toEqual([]);
  });

  it('keeps the phone app on the letter version', () => {
    expect(MODULE_LEVELS.peripheral_view.map((level) => level.id)).toEqual(['left', 'center', 'right', 'both']);
    expect(phone.MODULE_LEVELS.peripheral_view.map((level) => level.id)).toEqual(['left', 'right', 'both']);
    expect(phone.PEDIATRIC_GAME_FAMILIES).toEqual([]);
    expect(phone.getHowToPlay('peripheral_view').subtitle).toContain('Tap letters');
  });
});

function findDetail(value: unknown): unknown {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (record.detail && typeof record.detail === 'object') return record.detail;
  for (const child of Object.values(record)) {
    const hit = findDetail(child);
    if (hit) return hit;
  }
  return null;
}
