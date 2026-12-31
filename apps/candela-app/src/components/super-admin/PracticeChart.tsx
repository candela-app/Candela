'use client';

import { useState } from 'react';
import { TABLE_HEAD } from '@/components/admin/AdminUi';

interface Day {
  day: string;
  sessions: number;
}

/** The second value of each day, such as how many patients practised. */
interface Detail<D> {
  label: string;
  of: (day: D) => string;
}

const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const count = (value: number, word: string) => `${value} ${word}${value === 1 ? '' : 's'}`;

/** A round number at or above the largest value, that halves to a whole number. */
export function axisTop(max: number): number {
  if (max <= 2) return 2;
  const step = 10 ** Math.floor(Math.log10(max));
  const top = [1, 2, 4, 6, 8, 10].map((n) => n * step).find((n) => n >= max)!;
  return top % 2 === 0 ? top : top + 1;
}

export const PATIENTS_DETAIL: Detail<Day & { patients: number }> = {
  label: 'Sparks',
  of: (day) => count(day.patients, 'Spark'),
};

/** Practice sessions per day, oldest first. */
export function PracticeChart<D extends Day>({ days, detail, low = false }: { days: D[]; detail: Detail<D>; low?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const top = axisTop(Math.max(...days.map((day) => day.sessions)));
  const shown = active === null ? null : days[active];
  const height = low ? 'h-[88px]' : 'h-40';

  return (
    <div>
      <div className="relative mt-4 flex gap-2">
        <div aria-hidden className={`relative ${height} w-8 shrink-0 text-right text-[11px] tabular-nums text-[var(--doc-muted)]`}>
          {[top, top / 2, 0].map((tick, index) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${index * 50}%` }}>
              {tick}
            </span>
          ))}
        </div>
        <div className={`relative ${height} min-w-0 flex-1`} onMouseLeave={() => setActive(null)}>
          {[0, 50, 100].map((line) => (
            <span key={line} aria-hidden className="absolute inset-x-0 border-t border-[var(--doc-border)]" style={{ top: `${line}%` }} />
          ))}
          <div className="absolute inset-0 flex">
            {days.map((day, index) => (
              <button
                key={day.day}
                type="button"
                aria-label={`${dayLabel(day.day)}: ${count(day.sessions, 'session')}, ${detail.of(day)}`}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                className="flex h-full min-w-0 flex-1 items-end justify-center px-px focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
              >
                <span
                  className={`block w-full max-w-[24px] rounded-t-[4px] bg-[var(--doc-accent)] transition-opacity ${
                    active !== null && active !== index ? 'opacity-40' : ''
                  }`}
                  style={{ height: `${(day.sessions / top) * 100}%` }}
                />
              </button>
            ))}
          </div>
          {shown && active !== null ? (
            <div
              role="presentation"
              className="pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-lg border border-[var(--doc-border)] bg-white px-3 py-2 text-[12px] shadow-lg"
              style={active < days.length / 2 ? { left: `${((active + 1) / days.length) * 100}%` } : { right: `${(1 - active / days.length) * 100}%` }}
            >
              <span className="block font-semibold">{count(shown.sessions, 'session')}</span>
              <span className="block text-[var(--doc-muted)]">{detail.of(shown)}</span>
              <span className="block text-[var(--doc-muted)]">{dayLabel(shown.day)}</span>
            </div>
          ) : null}
        </div>
      </div>
      <div aria-hidden className="ml-10 mt-2 flex justify-between text-[11px] text-[var(--doc-muted)]">
        <span>{dayLabel(days[0].day)}</span>
        <span>{dayLabel(days[Math.floor(days.length / 2)].day)}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

export function PracticeTable<D extends Day>({ days, detail }: { days: D[]; detail: Detail<D> }) {
  return (
    <details className="mt-4 text-[13px]">
      <summary className="w-fit cursor-pointer font-semibold text-[var(--doc-primary)]">Show as a table</summary>
      <div className="mt-3 max-h-72 overflow-y-auto rounded-xl border border-[var(--doc-border)]">
        <table className="w-full text-left">
          <thead className={TABLE_HEAD}>
            <tr>
              <th scope="col" className="px-4 py-2 font-semibold">Day</th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">Sessions</th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">{detail.label}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--doc-border)] tabular-nums">
            {days.slice().reverse().map((day) => (
              <tr key={day.day}>
                <td className="px-4 py-2">{dayLabel(day.day)}</td>
                <td className="px-4 py-2 text-right">{day.sessions}</td>
                <td className="px-4 py-2 text-right">{detail.of(day)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
