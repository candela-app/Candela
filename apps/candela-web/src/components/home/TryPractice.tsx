'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import s from './Landing.module.css';

const ROUNDS = 8;
/** How long a light stays before it counts as a timeout. */
const LIGHT_MS = 2500;
const GAP_MIN_MS = 450;
const GAP_MAX_MS = 1000;
const COLUMNS = 4;
const ROWS = 3;
const DECOYS = 3;

type Spot = { x: number; y: number };
type Result = 'correct' | 'timeout';
type Phase = 'idle' | 'playing' | 'done';

function pickSpots(count: number): Spot[] {
  const cells = Array.from({ length: COLUMNS * ROWS }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells.slice(0, count).map((cell) => ({
    x: ((cell % COLUMNS) + 0.5 + (Math.random() - 0.5) * 0.3) * (100 / COLUMNS),
    y: (Math.floor(cell / COLUMNS) + 0.5 + (Math.random() - 0.5) * 0.2) * (100 / ROWS),
  }));
}

/** A short sample in the style of the real activities. It is not one of them, and nothing is saved. */
export function TryPractice() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [round, setRound] = useState(0);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [lit, setLit] = useState(false);
  const [rounds, setRounds] = useState<Array<{ result: Result; ms: number }>>([]);
  const [wrongTaps, setWrongTaps] = useState(0);
  const [misses, setMisses] = useState(0);
  const timer = useRef<number>();
  const shownAt = useRef(0);
  const keyboard = useRef(false);
  const target = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const nextRound = useCallback((index: number) => {
    window.clearTimeout(timer.current);
    setLit(false);
    if (index >= ROUNDS) {
      timer.current = window.setTimeout(() => setPhase('done'), 350);
      return;
    }
    setRound(index);
    timer.current = window.setTimeout(
      () => {
        setSpots(pickSpots(DECOYS + 1));
        setLit(true);
        shownAt.current = performance.now();
        timer.current = window.setTimeout(() => {
          setRounds((list) => [...list, { result: 'timeout', ms: LIGHT_MS }]);
          nextRound(index + 1);
        }, LIGHT_MS);
      },
      GAP_MIN_MS + Math.random() * (GAP_MAX_MS - GAP_MIN_MS),
    );
  }, []);

  useEffect(() => {
    if (lit && keyboard.current) target.current?.focus();
  }, [lit]);

  useEffect(() => {
    if (phase === 'done' && keyboard.current) summary.current?.focus();
  }, [phase]);

  function start(event: React.MouseEvent) {
    // A click made with Enter or Space has no pointer detail.
    keyboard.current = event.detail === 0;
    setRounds([]);
    setWrongTaps(0);
    setMisses(0);
    setSpots([]);
    setPhase('playing');
    nextRound(0);
  }

  function hit(event: React.SyntheticEvent) {
    event.stopPropagation();
    if (!lit) return;
    const ms = performance.now() - shownAt.current;
    setRounds((list) => [...list, { result: 'correct', ms }]);
    nextRound(round + 1);
  }

  const correct = rounds.filter((r) => r.result === 'correct');
  const timeouts = rounds.length - correct.length;
  const accuracy = Math.round((correct.length / Math.max(1, rounds.length + wrongTaps + misses)) * 100);
  const slowest = Math.max(1, ...rounds.map((r) => r.ms));
  const average = correct.length ? correct.reduce((sum, r) => sum + r.ms, 0) / correct.length / 1000 : null;

  return (
    <section id="try" className={s.try} aria-labelledby="try-title">
      <div className={`${s.wrap} ${s.tryGrid}`}>
        <div className={s.tryCopy}>
          <h2 id="try-title" className={s.h2}>
            {phase === 'done' ? 'That was one short session.' : 'Try fifteen seconds of it.'}
          </h2>
          <p className={s.lead}>
            {phase === 'done'
              ? 'Your doctor sees these same measures for each session you complete, next to your earlier ones.'
              : 'Tap each green light as soon as you see it. Leave the grey ones alone.'}
          </p>
          <p className={s.fine}>A sample for this page. Nothing is saved, and it is not an eye test.</p>
        </div>

        <div className={s.field}>
          {phase === 'idle' ? (
            <div className={s.fieldCenter}>
              <span aria-hidden className={s.idleLight} />
              <button type="button" onClick={start} className={s.mainBtn}>
                Start
              </button>
            </div>
          ) : null}

          {phase === 'playing' ? (
            <div className={s.play} onPointerDown={() => lit && setMisses((n) => n + 1)}>
              <p className={s.count} aria-hidden>
                {round + 1} of {ROUNDS}
              </p>
              {lit
                ? spots.map((spot, i) =>
                    i === 0 ? (
                      <button
                        key="target"
                        ref={target}
                        type="button"
                        aria-label="Green light"
                        className={s.target}
                        style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                        onPointerDown={hit}
                        onClick={(event) => event.detail === 0 && hit(event)}
                      />
                    ) : (
                      <span
                        key={i}
                        aria-hidden
                        className={s.decoy}
                        style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          setWrongTaps((n) => n + 1);
                        }}
                      />
                    ),
                  )
                : null}
            </div>
          ) : null}

          {phase === 'done' ? (
            <div className={s.result}>
              <h3 ref={summary} tabIndex={-1} className={s.resultTitle}>
                Your session
              </h3>
              <dl className={s.figures}>
                <div>
                  <dt>Accuracy</dt>
                  <dd>{accuracy}%</dd>
                </div>
                <div>
                  <dt>Average reaction</dt>
                  <dd>{average === null ? '–' : `${average.toFixed(2)} s`}</dd>
                </div>
              </dl>
              <ol className={s.bars} aria-label="Reaction time for each light">
                {rounds.map((r, i) => (
                  <li key={i}>
                    <span className={s.barValue}>{r.result === 'timeout' ? 'Timeout' : (r.ms / 1000).toFixed(2)}</span>
                    <span
                      aria-hidden
                      className={r.result === 'timeout' ? s.barOut : s.bar}
                      style={{ height: `${Math.max(6, (r.ms / slowest) * 78)}%` }}
                    />
                  </li>
                ))}
              </ol>
              <p className={s.barCaption}>Seconds to tap each light. Shorter is faster.</p>
              <div className={s.resultFoot}>
                <p>
                  {wrongTaps} wrong {wrongTaps === 1 ? 'tap' : 'taps'}, {misses} {misses === 1 ? 'miss' : 'misses'},{' '}
                  {timeouts} {timeouts === 1 ? 'timeout' : 'timeouts'}
                </p>
                <button type="button" onClick={start} className={s.quietBtn}>
                  Try again
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
