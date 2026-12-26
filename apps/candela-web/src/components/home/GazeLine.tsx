'use client';

import { useEffect, useId, useRef } from 'react';
import s from './Landing.module.css';

const SAMPLES = 240;
const JUMPS = [0.72, 0.24, 0.6, 0.14, 0.8, 0.38];

/** Each line is one way the eyes move. Input is 0 to 1 across the page, output is 0 (top) to 1 (bottom). */
const MOVEMENTS = {
  /** Following something smoothly. */
  follow: (x: number) => 0.5 - Math.sin(x * Math.PI * 4) * 0.36,
  /** Jumping from one point to the next. */
  jump: (x: number) => {
    const at = x * JUMPS.length;
    const index = Math.min(JUMPS.length - 1, Math.floor(at));
    const next = JUMPS[Math.min(JUMPS.length - 1, index + 1)];
    const move = Math.min(1, Math.max(0, (at - index - 0.8) / 0.2));
    return JUMPS[index] + (next - JUMPS[index]) * move * move * (3 - 2 * move);
  },
  /** Tracing an uneven path. */
  trace: (x: number) => 0.5 - Math.sin(x * Math.PI * 3) * 0.24 - Math.sin(x * Math.PI * 7) * 0.16,
  /** Searching, then holding still. */
  settle: (x: number) => 0.5 - Math.sin(x * Math.PI * 14) * 0.42 * (1 - Math.min(1, x / 0.618)) ** 1.4,
};

export type GazeMovement = keyof typeof MOVEMENTS;

function pathFor(movement: GazeMovement) {
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const x = i / SAMPLES;
    return `${i ? 'L' : 'M'}${(x * 1000).toFixed(1)} ${(MOVEMENTS[movement](x) * 100).toFixed(2)}`;
  }).join('');
}

/** Section separator: a light follows the line as the visitor scrolls. */
export function GazeLine({ movement }: { movement: GazeMovement }) {
  const root = useRef<HTMLDivElement>(null);
  const gradient = `gaze${useId().replace(/:/g, '')}`;
  const path = pathFor(movement);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let frame = 0;

    const place = (x: number) => {
      node.style.setProperty('--x', `${(x * 100).toFixed(2)}%`);
      node.style.setProperty('--y', `${(MOVEMENTS[movement](x) * 100).toFixed(2)}%`);
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      place(0.618);
      return;
    }

    const update = () => {
      frame = 0;
      const box = node.getBoundingClientRect();
      const middle = (box.top + box.height / 2) / window.innerHeight;
      // Starts as the line comes into view and ends when it is in the upper part of the screen.
      place(Math.min(0.94, Math.max(0.06, 0.06 + ((0.95 - middle) / 0.75) * 0.88)));
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, [movement]);

  return (
    <div ref={root} aria-hidden className={s.gaze}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
        <path d={path} className={s.gazeBase} />
      </svg>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className={s.gazeLit}>
        <defs>
          <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="1000" y1="0" y2="0">
            <stop offset="0" stopColor="#93c5fd" stopOpacity="0" />
            <stop offset="0.15" stopColor="#93c5fd" />
            <stop offset="0.55" stopColor="#bae6fd" />
            <stop offset="1" stopColor="#a7f3d0" />
          </linearGradient>
        </defs>
        <path d={path} stroke={`url(#${gradient})`} />
      </svg>
      <span className={s.gazeLight} />
    </div>
  );
}
