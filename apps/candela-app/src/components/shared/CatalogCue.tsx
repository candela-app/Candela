'use client';

import { useRef, type ReactNode } from 'react';

function DigitReel({ digit, clock }: { digit: number; clock: string }) {
  const cells = [digit, ...Array.from({ length: 10 }, (_, index) => index % 10), digit];

  return (
    <span className="block h-4 overflow-hidden">
      <span
        className="digit-reel"
        style={{
          animation: `digit-reel ${clock}`,
          ['--reel-land' as string]: `-${cells.length - 1}rem`,
        }}
      >
        {cells.map((value, index) => (
          <span key={index} className="block h-4 text-center leading-4">
            {value}
          </span>
        ))}
      </span>
    </span>
  );
}

function PrescribedCount({
  count,
  duration,
  delay,
}: {
  count: number;
  duration: string;
  delay: number;
}) {
  if (count <= 0) {
    return (
      <span className="rounded-full bg-shell-hover px-2 py-0.5 text-[11px] font-semibold tabular-nums text-shell-muted">
        0
      </span>
    );
  }

  const digits = String(count).split('').map((value) => Number(value));

  return (
    <span className="inline-flex items-center -space-x-[2px] overflow-hidden rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold tabular-nums text-brand">
      {digits.map((digit, index) => (
        <DigitReel
          key={`${digit}-${index}`}
          digit={digit}
          clock={`${duration}s linear ${(delay + index * 0.08).toFixed(2)}s infinite`}
        />
      ))}
    </span>
  );
}

function ShineLabel({ children, clock }: { children: ReactNode; clock: string }) {
  return (
    <span className="count-shine">
      {children}
      <span aria-hidden="true" className="count-shine-glint" style={{ animation: `count-shine ${clock}` }}>
        {children}
      </span>
    </span>
  );
}

/** A label of the "Standard games / Pediatric games" switch: light passes over the word and the number rolls. */
export function CatalogCue({ label, count }: { label: string; count: number }) {
  const cue = useRef({
    duration: (2.6 + Math.random() * 0.3).toFixed(2),
    delay: Number((Math.random() * 1.2).toFixed(2)),
  });
  const clock = `${cue.current.duration}s linear ${cue.current.delay.toFixed(2)}s infinite`;

  return (
    <>
      {count > 0 ? <ShineLabel clock={clock}>{label}</ShineLabel> : label}
      <PrescribedCount count={count} duration={cue.current.duration} delay={cue.current.delay} />
    </>
  );
}
