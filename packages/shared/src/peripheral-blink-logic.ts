import type { DeviceTier, SessionResultData } from './types';

/**
 * Peripheral View, blink version.
 *
 * The player looks at a center mark. One triangle in a triangle honeycomb blinks
 * in the chosen part of the screen, and the player taps it. By default it keeps
 * blinking until it is tapped and the grid itself is not drawn. Both are settings.
 *
 * Positions are screen positions. Without a measured viewing distance they are
 * not degrees of visual angle, so results compare only on a similar screen.
 */

export type BlinkZone = 'left' | 'center' | 'right';
/** `both` means the left and right parts, mixed. */
export type BlinkField = BlinkZone | 'both';
export type BlinkRing = 'near' | 'middle' | 'far';
export type BlinkDifficulty = 'gentle' | 'standard' | 'challenge' | 'adaptive';
export type BlinkTriangleSize = 'small' | 'medium' | 'large';
export type BlinkMarkPlace = 'middle' | 'opposite';

export const BLINK_ZONES: BlinkZone[] = ['left', 'center', 'right'];
export const BLINK_RINGS: BlinkRing[] = ['near', 'middle', 'far'];

export const BLINK_ROUND_OPTIONS = [20, 30, 40] as const;
export const DEFAULT_BLINK_ROUNDS = 30;

/** General flash limit is 3 per second. Repeated blinks here never pass 2 per second. */
export const BLINK_REPEAT_ON_MS = 250;
export const BLINK_REPEAT_OFF_MS = 250;
export const BLINK_REPEAT_COUNT = 3;
const BLINK_MIN_CYCLE_MS = 500;
/** Blinking until tapped: a clean tap within this many blinks makes Adaptive quicker. */
export const BLINK_QUICK_CATCH_BLINKS = 2;

/** Random quiet time before each blink, so it cannot be guessed. */
export const BLINK_WAIT_MIN_MS = 1000;
export const BLINK_WAIT_MAX_MS = 2800;
/** Time allowed to answer after the blink ends. */
export const BLINK_RESPONSE_MS = 3000;
export const BLINK_FEEDBACK_MS = 650;
/** How long a no-blink round stays quiet. */
export const BLINK_CATCH_MS = 2500;
/** The center mark changes shape for this long. */
export const BLINK_CENTER_CHECK_MS = 2500;
/** A tap sooner than this after the blink starts cannot be a response to it. */
export const BLINK_MIN_REACTION_MS = 150;
/** A tap on the triangle, or on one that shares an edge with it, counts. */
export const BLINK_HIT_RADIUS = 0.75;

/** Adaptive ladder, longest to shortest. */
export const BLINK_LADDER_MS = [800, 600, 450, 350, 250, 180, 130, 100] as const;
const BLINK_LADDER_START = 1;
/** Rounds needed at one length before it can be reported as caught reliably. */
export const BLINK_RELIABLE_MIN_ROUNDS = 3;
export const BLINK_RELIABLE_RATE = 2 / 3;

export interface BlinkDifficultyDef {
  id: BlinkDifficulty;
  name: string;
  note: string;
  /** Null when the length adapts. */
  blinkMs: number | null;
  repeats: number;
  rings: BlinkRing[];
}

export const BLINK_DIFFICULTIES: BlinkDifficultyDef[] = [
  {
    id: 'gentle',
    name: 'Gentle',
    note: 'Slow blinks, closer to the center',
    blinkMs: BLINK_REPEAT_ON_MS,
    repeats: BLINK_REPEAT_COUNT,
    rings: ['near', 'middle'],
  },
  { id: 'standard', name: 'Standard', note: 'Half-second blinks, any distance', blinkMs: 500, repeats: 1, rings: BLINK_RINGS },
  { id: 'challenge', name: 'Challenge', note: 'Quick blinks, farther out', blinkMs: 250, repeats: 1, rings: ['middle', 'far'] },
  { id: 'adaptive', name: 'Adaptive', note: 'Gets quicker after hits and slower after misses', blinkMs: null, repeats: 1, rings: BLINK_RINGS },
];

export function blinkDifficulty(id: string | null | undefined): BlinkDifficultyDef {
  return BLINK_DIFFICULTIES.find((item) => item.id === id) ?? BLINK_DIFFICULTIES[1];
}

/** Old links and assignments use left, right, and both. An unknown value falls back to both. */
export function resolveBlinkField(raw: string | null | undefined): BlinkField {
  return raw === 'left' || raw === 'right' || raw === 'center' ? raw : 'both';
}

export function blinkFieldLabel(field: BlinkField): string {
  if (field === 'left') return 'Left field';
  if (field === 'right') return 'Right field';
  if (field === 'center') return 'Center field';
  return 'Both fields';
}

export function zonesForField(field: BlinkField): BlinkZone[] {
  return field === 'both' ? ['left', 'right'] : [field];
}

/** The screen is split into three equal parts. */
export function zoneAt(x: number, width: number): BlinkZone {
  if (x < width / 3) return 'left';
  if (x > (width * 2) / 3) return 'right';
  return 'center';
}

const TRIANGLE_SIDE_PX: Record<DeviceTier, Record<BlinkTriangleSize, number>> = {
  mobile: { small: 56, medium: 66, large: 82 },
  tablet: { small: 70, medium: 88, large: 110 },
  tv: { small: 84, medium: 108, large: 136 },
};

export function blinkTriangleSide(tier: DeviceTier, size: BlinkTriangleSize): number {
  return TRIANGLE_SIDE_PX[tier][size];
}

export interface TriangleCell {
  id: string;
  cx: number;
  cy: number;
  up: boolean;
  zone: BlinkZone;
  ring: BlinkRing;
  /** Distance from the center mark in pixels. */
  distance: number;
}

export interface Point {
  x: number;
  y: number;
}

/** The mark sits mid-screen, or at the far side so one field can reach wider. */
export function centerMarkPoint(field: BlinkField, place: BlinkMarkPlace, width: number, height: number): Point {
  const y = height / 2;
  if (place === 'opposite' && field === 'left') return { x: width * 0.9, y };
  if (place === 'opposite' && field === 'right') return { x: width * 0.1, y };
  return { x: width / 2, y };
}

export function trianglePoints(cx: number, cy: number, side: number, up: boolean, scale = 1): string {
  const s = side * scale;
  const h = (s * Math.sqrt(3)) / 2;
  const dir = up ? 1 : -1;
  // cy is the centroid: two thirds of the height to the tip, one third to the base.
  return [
    `${(cx).toFixed(1)},${(cy - dir * ((2 * h) / 3)).toFixed(1)}`,
    `${(cx + s / 2).toFixed(1)},${(cy + dir * (h / 3)).toFixed(1)}`,
    `${(cx - s / 2).toFixed(1)},${(cy + dir * (h / 3)).toFixed(1)}`,
  ].join(' ');
}

/**
 * Edge-to-edge triangles, whole triangles only, fitted inside each chosen third.
 * Nothing is placed on or right beside the center mark.
 */
export function buildTriangleGrid(input: {
  width: number;
  height: number;
  side: number;
  field: BlinkField;
  mark: Point;
  padding?: number;
  /** Kept free at the bottom for the game buttons. */
  bottomSpace?: number;
}): TriangleCell[] {
  const { width, height, side, field, mark } = input;
  const padding = input.padding ?? 12;
  const bottom = input.bottomSpace ?? 48;
  const rowHeight = (side * Math.sqrt(3)) / 2;
  const usableHeight = height - padding - bottom;
  const zoneWidth = width / 3 - padding * 2;
  const rows = Math.floor(usableHeight / rowHeight);
  const cols = Math.floor((zoneWidth - side) / (side / 2)) + 1;
  if (rows < 1 || cols < 1) return [];
  const top = padding + (usableHeight - rows * rowHeight) / 2;
  const blockWidth = side + (cols - 1) * (side / 2);

  const raw: Omit<TriangleCell, 'ring'>[] = [];
  for (const zone of zonesForField(field)) {
    const zoneLeft = (BLINK_ZONES.indexOf(zone) * width) / 3 + (width / 3 - blockWidth) / 2;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const up = (row + col) % 2 === 0;
        const cx = zoneLeft + side / 2 + col * (side / 2);
        const cy = top + row * rowHeight + (up ? (rowHeight * 2) / 3 : rowHeight / 3);
        const distance = Math.hypot(cx - mark.x, cy - mark.y);
        if (distance < side * 1.15) continue;
        raw.push({ id: `${zone}-${row}-${col}`, cx, cy, up, zone, distance });
      }
    }
  }

  // Three equal-sized groups by distance, so every ring has triangles on any screen.
  const distances = raw.map((cell) => cell.distance).sort((a, b) => a - b);
  const nearLimit = distances[Math.max(0, Math.ceil(distances.length / 3) - 1)];
  const middleLimit = distances[Math.max(0, Math.ceil((distances.length * 2) / 3) - 1)];
  return raw.map((cell) => ({
    ...cell,
    ring: cell.distance <= nearLimit ? 'near' : cell.distance <= middleLimit ? 'middle' : 'far',
  }));
}

export type BlinkRoundKind = 'blink' | 'catch' | 'center_check';

export interface BlinkRound {
  kind: BlinkRoundKind;
  zone: BlinkZone | null;
  ring: BlinkRing | null;
  waitMs: number;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const next = items.slice();
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function randomWait(random: () => number): number {
  return Math.round(BLINK_WAIT_MIN_MS + random() * (BLINK_WAIT_MAX_MS - BLINK_WAIT_MIN_MS));
}

/**
 * Every side and distance gets an equal share of blinks, in random order.
 * About one in ten extra rounds has no blink and one in six is a center check.
 * Extra rounds never open the session and never follow each other.
 */
export function buildBlinkSchedule(input: {
  field: BlinkField;
  difficulty: BlinkDifficulty;
  rounds: number;
  random?: () => number;
}): BlinkRound[] {
  const random = input.random ?? Math.random;
  const rounds = Math.max(1, Math.round(input.rounds));
  const rings = blinkDifficulty(input.difficulty).rings;
  const spots = zonesForField(input.field).flatMap((zone) => rings.map((ring) => ({ zone, ring })));
  const blinks: BlinkRound[] = [];
  while (blinks.length < rounds) {
    for (const spot of shuffled(spots, random)) {
      if (blinks.length >= rounds) break;
      blinks.push({ kind: 'blink', zone: spot.zone, ring: spot.ring, waitMs: randomWait(random) });
    }
  }

  const extras = shuffled<BlinkRoundKind>(
    [
      ...Array.from({ length: Math.max(1, Math.round(rounds / 10)) }, () => 'catch' as const),
      ...Array.from({ length: Math.max(1, Math.round(rounds / 6)) }, () => 'center_check' as const),
    ],
    random,
  );
  // One extra at most after each blink, starting from the second.
  const slots = shuffled(Array.from({ length: Math.max(0, rounds - 1) }, (_, i) => i + 1), random)
    .slice(0, extras.length)
    .sort((a, b) => a - b);
  const extraAfter = new Map(slots.map((slot, i) => [slot, extras[i]]));
  return blinks.flatMap((round, index) => {
    const extra = extraAfter.get(index);
    return extra ? [round, { kind: extra, zone: null, ring: null, waitMs: randomWait(random) }] : [round];
  });
}

/** A triangle in the planned side and distance, avoiding the one used last. */
export function pickBlinkCell(
  cells: readonly TriangleCell[],
  round: Pick<BlinkRound, 'zone' | 'ring'>,
  lastId: string | null,
  random: () => number = Math.random,
): TriangleCell | null {
  const inZone = cells.filter((cell) => cell.zone === round.zone);
  const exact = inZone.filter((cell) => cell.ring === round.ring);
  const pool = exact.length > 0 ? exact : inZone;
  const fresh = pool.filter((cell) => cell.id !== lastId);
  const from = fresh.length > 0 ? fresh : pool;
  return from.length > 0 ? from[Math.floor(random() * from.length)] : null;
}

export interface BlinkLadder {
  index: number;
  streak: number;
}

export function startBlinkLadder(): BlinkLadder {
  return { index: BLINK_LADDER_START, streak: 0 };
}

export function ladderBlinkMs(ladder: BlinkLadder): number {
  return BLINK_LADDER_MS[ladder.index];
}

/** Two hits in a row make the blink shorter. One miss makes it longer. */
export function advanceBlinkLadder(ladder: BlinkLadder, hit: boolean): BlinkLadder {
  if (!hit) return { index: Math.max(0, ladder.index - 1), streak: 0 };
  if (ladder.streak + 1 < 2) return { index: ladder.index, streak: ladder.streak + 1 };
  return { index: Math.min(BLINK_LADDER_MS.length - 1, ladder.index + 1), streak: 0 };
}

/** From the start of one blink to the start of the next. */
export function blinkCycleMs(blinkMs: number): number {
  return Math.max(BLINK_MIN_CYCLE_MS, blinkMs + BLINK_REPEAT_OFF_MS);
}

/** How many blinks have started by this moment, counting the first. */
export function blinksShownAt(elapsedMs: number, blinkMs: number, repeats: number): number {
  return Math.min(Math.max(1, repeats), Math.floor(Math.max(0, elapsedMs) / blinkCycleMs(blinkMs)) + 1);
}

/** Is the blink lit at this moment? `repeats` is Infinity when it blinks until tapped. */
export function blinkIsLit(elapsedMs: number, blinkMs: number, repeats: number): boolean {
  if (elapsedMs < 0) return false;
  if (repeats <= 1) return elapsedMs < blinkMs;
  const cycle = blinkCycleMs(blinkMs);
  return Math.floor(elapsedMs / cycle) < repeats && elapsedMs % cycle < blinkMs;
}

export function blinkTotalMs(blinkMs: number, repeats: number): number {
  return repeats <= 1 ? blinkMs : (repeats - 1) * blinkCycleMs(blinkMs) + blinkMs;
}

/** Distance from the tap to the blink, in triangle sides. */
export function tapOffset(tap: Point, cell: Pick<TriangleCell, 'cx' | 'cy'>, side: number): number {
  return Math.hypot(tap.x - cell.cx, tap.y - cell.cy) / side;
}

export function tapHitsBlink(tap: Point, cell: Pick<TriangleCell, 'cx' | 'cy'>, side: number): boolean {
  return tapOffset(tap, cell, side) <= BLINK_HIT_RADIUS;
}

/** `wrong`: tapped another place. `timeout`: no tap, so the blink was missed. */
export type BlinkOutcome = 'correct' | 'wrong' | 'timeout';

export interface BlinkTrialRecord {
  round: number;
  zone: BlinkZone;
  ring: BlinkRing;
  /** Length of one flash. In adaptive play this changes from round to round. */
  blinkMs: number;
  outcome: BlinkOutcome;
  /** Blinks shown up to the tap, counting the first. */
  blinksShown: number;
  /** Taps in another place before this blink was tapped. Only when it blinks until tapped. */
  wrongTaps: number;
  /** From the start of the first blink to the tap. */
  reactionMs: number | null;
  /** Distance from the tap to the blink, in triangle sides. */
  tapOffset: number | null;
  atMs: number;
}

export interface BlinkSpotSummary {
  zone: BlinkZone;
  ring: BlinkRing;
  shown: number;
  caught: number;
  /** Average blinks before the tap. Only when it blinks until tapped. */
  avgBlinks?: number;
}

export interface BlinkSummary {
  spots: BlinkSpotSummary[];
  /**
   * Shortest length caught at least two times in three, over three or more rounds.
   * Always null when it blinks until tapped, because every blink is caught in the end.
   */
  shortestReliableMs: number | null;
}

/** Average to one decimal. Null when there is nothing to average. */
export function averageBlinks(counts: readonly number[]): number | null {
  if (counts.length === 0) return null;
  return Math.round((counts.reduce((sum, count) => sum + count, 0) / counts.length) * 10) / 10;
}

export function summarizeBlinkTrials(
  trials: readonly (Pick<BlinkTrialRecord, 'zone' | 'ring' | 'blinkMs' | 'outcome'> & { blinksShown?: number })[],
  untilTapped = false,
): BlinkSummary {
  const spots: BlinkSpotSummary[] = [];
  const lengths = new Map<number, { shown: number; caught: number }>();
  for (const trial of trials) {
    const caught = trial.outcome === 'correct' ? 1 : 0;
    let spot = spots.find((item) => item.zone === trial.zone && item.ring === trial.ring);
    if (!spot) {
      spot = { zone: trial.zone, ring: trial.ring, shown: 0, caught: 0 };
      spots.push(spot);
    }
    spot.shown += 1;
    spot.caught += caught;
    const length = lengths.get(trial.blinkMs) ?? { shown: 0, caught: 0 };
    lengths.set(trial.blinkMs, { shown: length.shown + 1, caught: length.caught + caught });
  }
  if (untilTapped) {
    for (const spot of spots) {
      const average = averageBlinks(
        trials.flatMap((trial) =>
          trial.zone === spot.zone && trial.ring === spot.ring && trial.blinksShown != null ? [trial.blinksShown] : [],
        ),
      );
      if (average != null) spot.avgBlinks = average;
    }
  }
  spots.sort(
    (a, b) =>
      BLINK_ZONES.indexOf(a.zone) - BLINK_ZONES.indexOf(b.zone) ||
      BLINK_RINGS.indexOf(a.ring) - BLINK_RINGS.indexOf(b.ring),
  );
  if (untilTapped) return { spots, shortestReliableMs: null };
  const reliable = Array.from(lengths.entries())
    .filter(([, row]) => row.shown >= BLINK_RELIABLE_MIN_ROUNDS && row.caught / row.shown >= BLINK_RELIABLE_RATE)
    .map(([ms]) => ms);
  return { spots, shortestReliableMs: reliable.length > 0 ? Math.min(...reliable) : null };
}

export interface PeripheralBlinkSessionResultData extends SessionResultData {
  peripheralStyle: 'blink';
  peripheralField: BlinkField;
  difficulty: BlinkDifficulty;
  deviceTier: DeviceTier;
  triangleSidePx: number;
  triangleCount: number;
  markPlace: BlinkMarkPlace;
  /** The triangle kept blinking until it was tapped. */
  untilTapped: boolean;
  /** A tone played with every blink, and in the no-blink rounds. */
  blinkSound: boolean;
  /** The triangle grid was not drawn. */
  outlinesHidden: boolean;
  centerChecksShown: number;
  centerChecksPassed: number;
  noBlinkRounds: number;
  /** Taps with no blink to answer. Also saved as `misses`. */
  falseTaps: number;
  shortestReliableMs: number | null;
  trials: BlinkTrialRecord[];
}

export function isPeripheralBlinkSessionResult(data: SessionResultData): data is PeripheralBlinkSessionResultData {
  return (data as Partial<PeripheralBlinkSessionResultData>).peripheralStyle === 'blink';
}

export function peripheralBlinkGameName(field: BlinkField): string {
  return `Peripheral View Blink (${field})`;
}

/** Stored sessions carry the name, so old letter sessions can be told apart. */
export function matchesPeripheralBlinkName(gameName: string | null | undefined): boolean {
  return (gameName ?? '').toLowerCase().includes('peripheral view blink');
}

interface PeripheralStyleRow {
  gameId: string;
  recordedAt: string;
  gameName?: string | null;
  detail?: unknown;
}

function isBlinkRow(row: PeripheralStyleRow): boolean {
  const detail = row.detail as { peripheralStyle?: unknown } | null | undefined;
  return detail?.peripheralStyle === 'blink' || matchesPeripheralBlinkName(row.gameName);
}

/**
 * The letter version and the blink version practise different skills, so one chart
 * must not mix them. Keeps the version played most recently. Other games pass through.
 */
export function latestPeripheralStyleOnly<T extends PeripheralStyleRow>(rows: readonly T[]): T[] {
  const peripheral = rows.filter((row) => row.gameId === 'peripheral_view');
  if (peripheral.length === 0) return rows.slice();
  const latest = peripheral.reduce((a, b) => (b.recordedAt > a.recordedAt ? b : a));
  const blink = isBlinkRow(latest);
  return rows.filter((row) => row.gameId !== 'peripheral_view' || isBlinkRow(row) === blink);
}
