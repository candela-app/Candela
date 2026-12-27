'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BLINK_CATCH_MS,
  BLINK_CENTER_CHECK_MS,
  BLINK_FEEDBACK_MS,
  BLINK_MIN_REACTION_MS,
  BLINK_QUICK_CATCH_BLINKS,
  BLINK_RESPONSE_MS,
  CLINICAL_INK,
  CLINICAL_WHITE,
  CLINICAL_YELLOW,
  DEFAULT_BLINK_ROUNDS,
  advanceBlinkLadder,
  blinkDifficulty,
  blinkFieldLabel,
  blinkIsLit,
  blinkTotalMs,
  blinkTriangleSide,
  blinksShownAt,
  buildBlinkSchedule,
  buildSessionMetrics,
  buildTriangleGrid,
  centerMarkPoint,
  clinicalColorSessionFields,
  clinicalColorSummaryItems,
  getContrastAdjustedColor,
  getDeviceTier,
  isDarkClinicalBg,
  isPeripheralLandscape,
  ladderBlinkMs,
  peripheralBlinkGameName,
  pickBlinkCell,
  playBlinkTone,
  playCorrectSoundAndHaptic,
  playMissPressSoundAndHaptic,
  playSuccessSoundAndHaptic,
  playWrongBubbleSoundAndHaptic,
  requestFullScreenSafe,
  resolveBlinkField,
  startBlinkLadder,
  summarizeBlinkTrials,
  tapHitsBlink,
  tapOffset,
  trianglePoints,
  useHowToPlayGate,
  type BlinkLadder,
  type BlinkOutcome,
  type BlinkRound,
  type BlinkTrialRecord,
  type PeripheralBlinkSessionResultData,
  type TriangleCell,
} from '@candela/shared';
import { useAuth } from '@/lib/auth-context';
import { ClickToStartOverlay } from '../shared/ClickToStartOverlay';
import { FullscreenToggleButton } from '../shared/FullscreenToggleButton';
import { GameMenuDrawer } from '../shared/GameMenuDrawer';
import { GameResultsModal } from '../shared/GameResultsModal';
import { HowToPlayManual } from '../shared/HowToPlayManual';
import { useGameSessionLock } from '../shared/useGameSessionLock';
import { PeripheralBlinkSettings, type PeripheralBlinkSettingsValue } from './PeripheralBlinkSettings';
import styles from './PeripheralBlinkGame.module.css';

const MARK_RADIUS = 14;
const MARK_TAP_RADIUS = 34;
const TRIANGLE_SCALE = 0.84;
/** Taps closer together than this count once. */
const FALSE_TAP_GAP_MS = 400;
/** A blink shown this much too long (a slow device) is thrown away and replayed. */
const LATE_FRAME_MS = 60;
const MAX_REPLAYED_ROUNDS = 10;
const HINT_MS = 1400;
/** One soft, silent buzz, unlike the double pulse of a wrong tap. */
const MISSED_BLINK_VIBRATION_MS = 120;

type Phase = 'wait' | 'blink' | 'catch' | 'check' | 'feedback';

/** Lives outside React state so a render can never change how long a blink lasts. */
interface Engine {
  schedule: BlinkRound[];
  index: number;
  phase: Phase;
  /** Playing time in ms. It stands still while paused. */
  now: number;
  phaseStart: number;
  lastFrame: number | null;
  cell: TriangleCell | null;
  lastCellId: string | null;
  blinkMs: number;
  /** Infinity when it blinks until tapped. */
  repeats: number;
  /** Tones played this round. */
  tones: number;
  /** Taps in another place while the current triangle blinks. */
  wrongTaps: number;
  lastWrongTapAt: number;
  lit: boolean;
  litSince: number;
  ladder: BlinkLadder;
  trials: BlinkTrialRecord[];
  clicks: number;
  falseTaps: number;
  lastFalseTapAt: number;
  checksShown: number;
  checksPassed: number;
  catches: number;
  replayed: number;
}

function newEngine(schedule: BlinkRound[]): Engine {
  return {
    schedule,
    index: 0,
    phase: 'wait',
    now: 0,
    phaseStart: 0,
    lastFrame: null,
    cell: null,
    lastCellId: null,
    blinkMs: 0,
    repeats: 1,
    tones: 0,
    wrongTaps: 0,
    lastWrongTapAt: -Infinity,
    lit: false,
    litSince: 0,
    ladder: startBlinkLadder(),
    trials: [],
    clicks: 0,
    falseTaps: 0,
    lastFalseTapAt: -Infinity,
    checksShown: 0,
    checksPassed: 0,
    catches: 0,
    replayed: 0,
  };
}

/** Android phones and tablets vibrate. iPhones, iPads, and computers ignore this. 0 stops a vibration. */
function vibrate(ms: number): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
}

function starPoints(cx: number, cy: number, radius: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? radius : radius * 0.45;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}

export function PeripheralBlinkGame({
  field: fieldProp,
  pediatric = false,
  onExit,
}: {
  field?: string;
  /** Opened from the pediatric list: gentler starting settings. Everything can still be changed. */
  pediatric?: boolean;
  onExit?: () => void;
}) {
  const field = resolveBlinkField(fieldProp);
  const { session } = useAuth();
  const patientName = session?.user?.name?.trim() || 'Demo Spark';
  const deviceTier = useMemo(() => getDeviceTier(), []);
  const {
    showHowToPlay,
    howToPlayMode,
    isSettingsOpen,
    setIsSettingsOpen,
    isMenuOpen,
    setIsMenuOpen,
    finishHowToPlay,
    openHowToPlay,
    closeHowToPlay,
    playBlocked,
  } = useHowToPlayGate();
  useGameSessionLock(true);

  const [settings, setSettings] = useState<PeripheralBlinkSettingsValue>(() => ({
    difficulty: pediatric ? 'gentle' : 'standard',
    rounds: pediatric ? 20 : DEFAULT_BLINK_ROUNDS,
    triangleSize: pediatric ? 'large' : 'medium',
    markPlace: 'middle',
    untilTapped: true,
    showOutlines: false,
    playful: pediatric,
    vibration: true,
    blinkSound: true,
    bgColor: CLINICAL_INK,
    stimulusColor: pediatric ? CLINICAL_YELLOW : CLINICAL_WHITE,
    contrast: 1,
  }));
  const [started, setStarted] = useState(false);
  /** Asked every time the game opens. The answer is not saved. */
  const [seizureCheck, setSeizureCheck] = useState<'ask' | 'clear' | 'stop'>('ask');
  const [round, setRound] = useState(1);
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<{ cell: TriangleCell; caught: boolean } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [results, setResults] = useState<PeripheralBlinkSessionResultData | null>(null);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hidden, setHidden] = useState(false);

  const fieldRef = useRef<HTMLDivElement>(null);
  const blinkRef = useRef<SVGPolygonElement>(null);
  const engineRef = useRef<Engine>(newEngine([]));
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const landscape = isPeripheralLandscape(size.w, size.h);
  const side = blinkTriangleSide(deviceTier, settings.triangleSize);
  const mark = useMemo(
    () => centerMarkPoint(field, settings.markPlace, size.w, size.h),
    [field, settings.markPlace, size.w, size.h],
  );
  const cells = useMemo(
    () => (landscape ? buildTriangleGrid({ width: size.w, height: size.h, side, field, mark }) : []),
    [landscape, size.w, size.h, side, field, mark],
  );
  const tooSmall = landscape && cells.length === 0;
  const running = started && seizureCheck === 'clear' && !playBlocked && !resultsOpen && !hidden && landscape && cells.length > 0;

  const dark = isDarkClinicalBg(settings.bgColor);
  const blinkColor = getContrastAdjustedColor(settings.stimulusColor, settings.bgColor, settings.contrast);
  const lineColor = getContrastAdjustedColor(settings.stimulusColor, settings.bgColor, 0.2);
  const markColor = dark ? '#38BDF8' : '#1D4ED8';
  const quietText = dark ? '#94A3B8' : '#475569';

  useEffect(() => {
    const node = fieldRef.current;
    if (!node) return;
    const read = () => setSize({ w: node.clientWidth, h: node.clientHeight });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const read = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, []);

  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
    },
    [],
  );

  const paintBlink = useCallback(
    (cell: TriangleCell | null) => {
      const node = blinkRef.current;
      if (!node) return;
      if (cell) node.setAttribute('points', trianglePoints(cell.cx, cell.cy, side, cell.up, TRIANGLE_SCALE));
      node.style.opacity = cell ? '1' : '0';
    },
    [side],
  );

  /**
   * Feedback after the player acts, or after a blink is missed. The blink, the star,
   * and a no-blink round never vibrate: that would tell the player when to tap.
   */
  const respond = useCallback(
    (play: () => void) => {
      play();
      if (!settings.vibration) vibrate(0);
    },
    [settings.vibration],
  );

  const showHint = useCallback((text: string) => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setHint(text);
    hintTimer.current = setTimeout(() => setHint(null), HINT_MS);
  }, []);

  /** Back to the quiet wait of the current round, with nothing shown. */
  const restartRound = useCallback(() => {
    const engine = engineRef.current;
    engine.phase = 'wait';
    engine.phaseStart = engine.now;
    engine.cell = null;
    engine.lit = false;
    paintBlink(null);
    setChecking(false);
    setFeedback(null);
  }, [paintBlink]);

  const finish = useCallback(() => {
    const engine = engineRef.current;
    const count = (outcome: BlinkOutcome) => engine.trials.filter((trial) => trial.outcome === outcome).length;
    const correct = count('correct');
    const now = new Date();
    respond(playSuccessSoundAndHaptic);
    setResults({
      patientName,
      sessionId: now.getTime(),
      date: now.toLocaleDateString('en-GB'),
      gameName: peripheralBlinkGameName(field),
      levelId: field,
      stimuliCount: engine.trials.length,
      letterSize: 0,
      speed: blinkDifficulty(settings.difficulty).name,
      durationSec: Math.round(engine.now / 1000),
      clicksTotal: engine.clicks,
      correct,
      ...buildSessionMetrics({
        correct,
        wrongTaps: engine.trials.reduce((sum, trial) => sum + trial.wrongTaps, count('wrong')),
        misses: engine.falseTaps,
        timeouts: count('timeout'),
        reactionMs: engine.trials.flatMap((trial) =>
          trial.outcome === 'correct' && trial.reactionMs != null ? [trial.reactionMs] : [],
        ),
      }),
      ...clinicalColorSessionFields(settings.bgColor, settings.stimulusColor, settings.contrast),
      endedBy: 'cleared',
      peripheralStyle: 'blink',
      peripheralField: field,
      difficulty: settings.difficulty,
      deviceTier,
      triangleSidePx: side,
      triangleCount: cells.length,
      markPlace: settings.markPlace,
      untilTapped: settings.untilTapped,
      blinkSound: settings.blinkSound,
      outlinesHidden: !settings.showOutlines,
      centerChecksShown: engine.checksShown,
      centerChecksPassed: engine.checksPassed,
      noBlinkRounds: engine.catches,
      falseTaps: engine.falseTaps,
      shortestReliableMs: summarizeBlinkTrials(engine.trials, settings.untilTapped).shortestReliableMs,
      trials: engine.trials,
    });
    setStarted(false);
    setResultsOpen(true);
  }, [cells.length, deviceTier, field, patientName, respond, settings, side]);

  const nextRound = useCallback(() => {
    const engine = engineRef.current;
    engine.index += 1;
    if (engine.index >= engine.schedule.length) {
      paintBlink(null);
      setChecking(false);
      setFeedback(null);
      finish();
      return;
    }
    setRound(engine.index + 1);
    restartRound();
  }, [finish, paintBlink, restartRound]);

  const recordBlink = useCallback(
    (outcome: BlinkOutcome, reactionMs: number | null, offset: number | null) => {
      const engine = engineRef.current;
      const cell = engine.cell;
      if (!cell) return;
      const blinksShown = blinksShownAt(engine.now - engine.phaseStart, engine.blinkMs, engine.repeats);
      engine.trials.push({
        round: engine.trials.length + 1,
        zone: cell.zone,
        ring: cell.ring,
        blinkMs: engine.blinkMs,
        blinksShown,
        wrongTaps: engine.wrongTaps,
        outcome,
        reactionMs: reactionMs == null ? null : Math.round(reactionMs),
        tapOffset: offset == null ? null : Math.round(offset * 100) / 100,
        atMs: Math.round(engine.now),
      });
      // Until tapped, every blink is caught in the end, so only a quick clean tap counts as a hit here.
      const quick = engine.wrongTaps === 0 && blinksShown <= BLINK_QUICK_CATCH_BLINKS;
      engine.ladder = advanceBlinkLadder(
        engine.ladder,
        outcome === 'correct' && (Number.isFinite(engine.repeats) || quick),
      );
      engine.lastCellId = cell.id;
      engine.phase = 'feedback';
      engine.phaseStart = engine.now;
      engine.lit = false;
      paintBlink(null);
      setFeedback({ cell, caught: outcome === 'correct' });
      if (outcome === 'correct') respond(playCorrectSoundAndHaptic);
      else if (outcome === 'wrong') respond(playWrongBubbleSoundAndHaptic);
      else respond(() => vibrate(MISSED_BLINK_VIBRATION_MS));
    },
    [paintBlink, respond],
  );

  const step = useCallback(
    (frame: number) => {
      const engine = engineRef.current;
      const delta = engine.lastFrame == null ? 0 : Math.max(0, frame - engine.lastFrame);
      engine.lastFrame = frame;
      engine.now += delta;
      const elapsed = engine.now - engine.phaseStart;
      const current = engine.schedule[engine.index];
      if (!current) return;

      // No-blink rounds sound the same as real ones, so the tone alone never earns a tap.
      const playDueTone = () => {
        if (!settings.blinkSound) return;
        const due = blinksShownAt(engine.now - engine.phaseStart, engine.blinkMs, engine.repeats);
        if (due <= engine.tones) return;
        engine.tones = due;
        playBlinkTone();
      };

      if (engine.phase === 'wait') {
        if (elapsed < current.waitMs) return;
        engine.phaseStart = engine.now;
        const def = blinkDifficulty(settings.difficulty);
        engine.blinkMs = def.blinkMs ?? ladderBlinkMs(engine.ladder);
        engine.repeats = settings.untilTapped ? Infinity : def.repeats;
        engine.tones = 0;
        if (current.kind === 'catch') {
          engine.phase = 'catch';
          playDueTone();
          return;
        }
        if (current.kind === 'center_check') {
          engine.phase = 'check';
          setChecking(true);
          return;
        }
        engine.cell = pickBlinkCell(cells, current, engine.lastCellId);
        engine.wrongTaps = 0;
        engine.phase = 'blink';
        engine.lit = true;
        engine.litSince = engine.now;
        paintBlink(engine.cell);
        playDueTone();
        return;
      }

      if (engine.phase === 'blink' || engine.phase === 'catch') playDueTone();

      if (engine.phase === 'blink') {
        const lit = blinkIsLit(elapsed, engine.blinkMs, engine.repeats);
        if (lit !== engine.lit) {
          const shownFor = engine.now - engine.litSince;
          engine.lit = lit;
          engine.litSince = engine.now;
          paintBlink(lit ? engine.cell : null);
          // Later blinks are not checked: a replay there would throw away the count so far.
          const firstBlink = blinksShownAt(elapsed, engine.blinkMs, engine.repeats) === 1;
          if (
            !lit &&
            firstBlink &&
            shownFor > engine.blinkMs + LATE_FRAME_MS &&
            engine.replayed < MAX_REPLAYED_ROUNDS
          ) {
            engine.replayed += 1;
            restartRound();
            return;
          }
        }
        if (elapsed >= blinkTotalMs(engine.blinkMs, engine.repeats) + BLINK_RESPONSE_MS) {
          recordBlink('timeout', null, null);
        }
        return;
      }

      if (engine.phase === 'catch' && elapsed >= BLINK_CATCH_MS) {
        engine.catches += 1;
        nextRound();
      } else if (engine.phase === 'check' && elapsed >= BLINK_CENTER_CHECK_MS) {
        engine.checksShown += 1;
        nextRound();
      } else if (engine.phase === 'feedback' && elapsed >= BLINK_FEEDBACK_MS) {
        nextRound();
      }
    },
    [
      cells,
      nextRound,
      paintBlink,
      recordBlink,
      restartRound,
      settings.blinkSound,
      settings.difficulty,
      settings.untilTapped,
    ],
  );

  const stepRef = useRef(step);
  stepRef.current = step;

  // A pause, a hidden tab, or a turned phone replays the current round from its quiet wait.
  useEffect(() => {
    if (!running) return;
    engineRef.current.lastFrame = null;
    restartRound();
    let id = 0;
    const loop = (frame: number) => {
      stepRef.current(frame);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(id);
      paintBlink(null);
    };
  }, [running, paintBlink, restartRound]);

  const passCheck = useCallback(() => {
    const engine = engineRef.current;
    engine.checksShown += 1;
    engine.checksPassed += 1;
    respond(playCorrectSoundAndHaptic);
    nextRound();
  }, [nextRound, respond]);

  const falseTap = useCallback(() => {
    const engine = engineRef.current;
    if (engine.now - engine.lastFalseTapAt < FALSE_TAP_GAP_MS) return;
    engine.lastFalseTapAt = engine.now;
    engine.falseTaps += 1;
    respond(playMissPressSoundAndHaptic);
    showHint(settings.blinkSound ? 'Tap only when you see a blink' : 'Wait for the blink, then tap');
    if (engine.phase === 'catch') {
      engine.catches += 1;
      nextRound();
    } else if (engine.phase !== 'check') {
      restartRound();
    }
  }, [nextRound, respond, restartRound, settings.blinkSound, showHint]);

  const handleTap = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!running || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const engine = engineRef.current;
    if (engine.phase === 'feedback') return;
    const box = event.currentTarget.getBoundingClientRect();
    const tap = { x: event.clientX - box.left, y: event.clientY - box.top };
    const onMark = Math.hypot(tap.x - mark.x, tap.y - mark.y) <= MARK_TAP_RADIUS;
    engine.clicks += 1;
    if (engine.phase === 'check' && onMark) {
      passCheck();
      return;
    }
    if (onMark) return;
    if (engine.phase !== 'blink' || !engine.cell) {
      falseTap();
      return;
    }
    // The event carries its own time, so a slow render does not add to the reaction time.
    const sinceFrame = engine.lastFrame == null ? 0 : Math.max(0, event.timeStamp - engine.lastFrame);
    const reaction = engine.now + sinceFrame - engine.phaseStart;
    if (reaction < BLINK_MIN_REACTION_MS) {
      falseTap();
      return;
    }
    const hit = tapHitsBlink(tap, engine.cell, side);
    if (!hit && settings.untilTapped) {
      // It keeps blinking. The tap is counted and the player can try again.
      if (engine.now - engine.lastWrongTapAt < FALSE_TAP_GAP_MS) return;
      engine.lastWrongTapAt = engine.now;
      engine.wrongTaps += 1;
      respond(playWrongBubbleSoundAndHaptic);
      showHint('Not there. Tap where it blinks');
      return;
    }
    recordBlink(hit ? 'correct' : 'wrong', reaction, tapOffset(tap, engine.cell, side));
  };

  const start = () => {
    requestFullScreenSafe();
    engineRef.current = newEngine(
      buildBlinkSchedule({ field, difficulty: settings.difficulty, rounds: settings.rounds }),
    );
    setRound(1);
    setChecking(false);
    setFeedback(null);
    setHint(null);
    setResultsOpen(false);
    setStarted(true);
  };

  const summary = [
    { label: 'Field', value: blinkFieldLabel(field) },
    { label: 'Difficulty', value: blinkDifficulty(settings.difficulty).name },
    { label: 'Rounds', value: settings.rounds },
    { label: 'Blinking', value: settings.untilTapped ? 'Until tapped' : 'Set number' },
    { label: 'Triangle outlines', value: settings.showOutlines ? 'Shown' : 'Hidden' },
    { label: 'Blink sound', value: settings.blinkSound ? 'On' : 'Off' },
    { label: 'Vibration', value: settings.vibration ? 'On' : 'Off' },
    ...clinicalColorSummaryItems(settings.bgColor, settings.stimulusColor, settings.contrast),
  ];

  return (
    <div className={styles.root} style={{ backgroundColor: settings.bgColor }}>
      <div ref={fieldRef} className={styles.field} onPointerDown={handleTap} data-testid="blink-field">
        {started && landscape ? (
          <svg className={styles.svg} viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden>
            {settings.showOutlines
              ? cells.map((cell) => (
                  <polygon
                    key={cell.id}
                    points={trianglePoints(cell.cx, cell.cy, side, cell.up, TRIANGLE_SCALE)}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                    data-testid="outline"
                  />
                ))
              : null}
            <polygon ref={blinkRef} className={styles.blink} fill={blinkColor} strokeLinejoin="round" data-testid="blink" />
            {feedback ? (
              <g>
                <polygon
                  points={trianglePoints(feedback.cell.cx, feedback.cell.cy, side, feedback.cell.up, TRIANGLE_SCALE)}
                  fill="none"
                  stroke={feedback.caught ? markColor : quietText}
                  strokeWidth={4}
                  strokeLinejoin="round"
                  strokeDasharray={feedback.caught ? undefined : '6 6'}
                />
                {feedback.caught ? (
                  <path
                    d={`M${feedback.cell.cx - 9} ${feedback.cell.cy} l6 7 l12 -14`}
                    fill="none"
                    stroke={markColor}
                    strokeWidth={4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null}
              </g>
            ) : null}
            {checking ? (
              <polygon
                points={starPoints(mark.x, mark.y, MARK_RADIUS + 5)}
                fill="#FBBF24"
                stroke={dark ? '#FFFFFF' : '#0F172A'}
                strokeWidth={1.5}
                data-testid="star"
              />
            ) : settings.playful ? (
              <g>
                <circle cx={mark.x} cy={mark.y} r={MARK_RADIUS + 4} fill={markColor} />
                <circle cx={mark.x - 6} cy={mark.y - 4} r={2.4} fill={settings.bgColor} />
                <circle cx={mark.x + 6} cy={mark.y - 4} r={2.4} fill={settings.bgColor} />
                <path
                  d={`M${mark.x - 7} ${mark.y + 4} q7 8 14 0`}
                  fill="none"
                  stroke={settings.bgColor}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                />
              </g>
            ) : (
              <g>
                <circle cx={mark.x} cy={mark.y} r={MARK_RADIUS} fill="none" stroke={markColor} strokeWidth={3} />
                <circle cx={mark.x} cy={mark.y} r={4} fill={markColor} />
              </g>
            )}
          </svg>
        ) : null}
      </div>

      {started && hint ? (
        <div className={styles.hint} role="status">
          {hint}
        </div>
      ) : null}

      {started && landscape && !tooSmall ? (
        <div className={styles.bar} style={{ color: quietText }}>
          <span>
            Round {round} of {engineRef.current.schedule.length}
          </span>
          <span className={styles.barButtons}>
            <FullscreenToggleButton />
            <button type="button" className={styles.menuButton} onClick={() => setIsMenuOpen(true)}>
              Menu
            </button>
          </span>
        </div>
      ) : null}

      {size.w > 0 && (!landscape || tooSmall) && !showHowToPlay && !isSettingsOpen ? (
        <div className={styles.gate} role="dialog" aria-label={tooSmall ? 'Screen too small' : 'Rotate to landscape'}>
          <h2>{tooSmall ? 'This screen is too small' : 'Turn your phone sideways'}</h2>
          <p>
            {tooSmall
              ? 'Choose smaller triangles in the settings, or make the window bigger.'
              : 'This game needs a wide screen, so the blinks can appear far enough to the side.'}
          </p>
          {tooSmall ? (
            <button type="button" onClick={() => setIsSettingsOpen(true)}>
              Open settings
            </button>
          ) : null}
          <button type="button" onClick={onExit}>
            Back to games
          </button>
        </div>
      ) : null}

      {landscape && !tooSmall && !started && !showHowToPlay && !isSettingsOpen && !resultsOpen ? (
        <ClickToStartOverlay
          title={`Peripheral View · ${blinkFieldLabel(field)}`}
          onStart={start}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onExit={onExit}
          accentModuleId="peripheral_view"
        >
          <p className="max-w-md text-[15px] leading-relaxed text-gray-300">
            Look at the center mark. When a triangle blinks, tap {settings.untilTapped ? 'it' : 'where it was'}.
          </p>
          <button
            type="button"
            onClick={start}
            className="min-h-[52px] rounded-full bg-[#818CF8] px-9 text-lg font-semibold text-slate-900"
          >
            Start
          </button>
          <p className={styles.safety}>
            This game has blinking lights, never more than two a second. If you have epilepsy or flashing lights affect
            you, ask your doctor before playing.
          </p>
        </ClickToStartOverlay>
      ) : null}

      {seizureCheck !== 'clear' ? (
        <div
          className="fixed inset-0 z-[1300] flex flex-col items-center justify-center gap-[21px] overflow-y-auto bg-[#06070D] p-[21px] text-center"
          role="dialog"
          aria-modal="true"
          aria-label="Before you play"
        >
          {seizureCheck === 'ask' ? (
            <>
              <h2 className="max-w-lg text-2xl font-semibold text-white">This game has blinking lights</h2>
              <p className="max-w-md text-[15px] leading-relaxed text-gray-300">
                Blinking lights can cause seizures in some people, even people who have never had one.
              </p>
              <p className="max-w-md text-lg font-semibold leading-relaxed text-white">
                Do you have epilepsy, have you ever had a seizure, or do flashing lights affect you?
              </p>
              <div className="flex flex-wrap justify-center gap-[13px]">
                <button
                  type="button"
                  onClick={() => setSeizureCheck('stop')}
                  className="min-h-[52px] rounded-full border border-gray-400 px-9 text-lg font-semibold text-white"
                >
                  Yes or not sure
                </button>
                <button
                  type="button"
                  onClick={() => setSeizureCheck('clear')}
                  className="min-h-[52px] rounded-full border border-gray-400 px-9 text-lg font-semibold text-white"
                >
                  No
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className="max-w-lg text-2xl font-semibold text-white">Please do not play this game</h2>
              <p className="max-w-md text-[15px] leading-relaxed text-gray-300">
                Blinking lights may not be safe for you. Talk to your doctor. They can choose another game.
              </p>
            </>
          )}
          <button type="button" onClick={onExit} className="min-h-[44px] px-6 text-[15px] font-semibold text-gray-300 underline">
            Back to games
          </button>
        </div>
      ) : null}

      <GameMenuDrawer
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        onQuit={() => {
          setIsMenuOpen(false);
          onExit?.();
        }}
        onReset={() => {
          setIsMenuOpen(false);
          setStarted(false);
        }}
        onOpenSettings={() => {
          setIsMenuOpen(false);
          setIsSettingsOpen(true);
        }}
        onOpenHowToPlay={() => {
          setIsMenuOpen(false);
          openHowToPlay();
        }}
        settingsSummary={summary}
        sessionInProgress={started}
      />

      <HowToPlayManual
        moduleId="peripheral_view"
        isOpen={showHowToPlay}
        mode={howToPlayMode}
        onContinue={finishHowToPlay}
        onClose={closeHowToPlay}
      />
      <PeripheralBlinkSettings
        isOpen={isSettingsOpen}
        field={field}
        value={settings}
        sessionRunning={started}
        onClose={() => setIsSettingsOpen(false)}
        onApply={(next) => {
          setSettings(next);
          setStarted(false);
          setIsSettingsOpen(false);
        }}
      />

      {results ? (
        <GameResultsModal
          isOpen={resultsOpen}
          onClose={() => {
            setResultsOpen(false);
            onExit?.();
          }}
          onReplay={start}
          data={results}
        />
      ) : null}
    </div>
  );
}
