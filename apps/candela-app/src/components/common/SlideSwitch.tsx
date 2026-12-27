'use client';

import { useRef, useState, type PointerEvent } from 'react';

/** How far the round part travels, in pixels. */
const TRAVEL = 24;
/** A smaller move than this is a tap. */
const TAP = 4;

/** A switch that can be dragged, tapped, or changed with the keyboard. */
export function SlideSwitch({
  on,
  onChange,
  disabled = false,
  labelledBy,
  describedBy,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  labelledBy: string;
  describedBy?: string;
}) {
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  /** Where the round part is while a finger holds it. */
  const [held, setHeld] = useState<number | null>(null);
  const rest = on ? TRAVEL : 0;
  const at = held ?? rest;

  function drag(event: PointerEvent) {
    if (start.current === null) return;
    const distance = event.clientX - start.current;
    if (Math.abs(distance) > TAP) moved.current = true;
    if (moved.current) setHeld(Math.min(TRAVEL, Math.max(0, rest + distance)));
  }

  function release() {
    start.current = null;
    if (held !== null && held > TRAVEL / 2 !== on) onChange(!on);
    setHeld(null);
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onPointerDown={(event) => {
        start.current = event.clientX;
        moved.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={drag}
      onPointerUp={release}
      onPointerCancel={() => {
        start.current = null;
        setHeld(null);
      }}
      onClick={() => {
        // The browser also sends a click after a drag, which `release` has already handled.
        if (!moved.current) onChange(!on);
        moved.current = false;
      }}
      className="shrink-0 cursor-pointer touch-pan-y select-none rounded-full py-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-default disabled:opacity-60"
    >
      <span
        className={`relative block h-8 w-14 rounded-full transition-colors motion-reduce:transition-none ${at > TRAVEL / 2 ? 'bg-brand' : 'bg-[#b9b4a6]'}`}
      >
        <span
          className={`absolute left-1 top-1 size-6 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] ${
            held === null ? 'transition-transform duration-200 motion-reduce:transition-none' : ''
          }`}
          style={{ transform: `translateX(${at}px)` }}
        />
      </span>
    </button>
  );
}
