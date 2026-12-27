'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { axisTop } from './PracticeChart';

/** Checked for colour blindness as a pair. Gold and the light blues are pale, so their numbers are always written out. */
export const NAVY = 'var(--doc-accent)';
export const GOLD = 'var(--doc-highlight)';
/** Steps of one colour, for groups that have an order. */
export const STEPS = ['#2c3e5c', '#5f7ba6', '#9db0cc'];
export const NEUTRAL = '#d8d3c5';

export interface Series {
  label: string;
  color: string;
}

interface Row {
  id: string;
  label: string;
  /** Shown when pointing at the row. */
  note?: string;
  href?: string;
  onOpen?: () => void;
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]';
const EMPTY = 'py-8 text-center text-[13px] text-[var(--doc-muted)]';

export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-[var(--doc-muted)]">
      {series.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: item.color }} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export function Tip({ title, lines, className }: { title: string; lines: string[]; className: string }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute z-20 hidden w-max max-w-[230px] rounded-lg border border-[var(--doc-border)] bg-white px-3 py-2 text-left text-[12px] text-[var(--doc-muted)] shadow-lg group-hover:block group-focus-visible:block ${className}`}
    >
      <span className="block font-semibold text-[var(--doc-text)]">{title}</span>
      {lines.map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </span>
  );
}

/** Names on the left, a scale with grid lines on the right. */
function RowFrame<R extends Row>({
  rows,
  top,
  lines,
  padded = false,
  plot,
}: {
  rows: R[];
  top: number;
  lines: (row: R) => string[];
  /** Leaves room at both ends for numbers beside the dots. */
  padded?: boolean;
  plot: (row: R) => ReactNode;
}) {
  const inset = padded ? 'left-6 right-6' : 'left-0 right-9';
  const layout = 'grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3';
  return (
    <div className="relative mt-4 text-[13px]">
      <div aria-hidden className={`absolute inset-x-0 bottom-6 top-0 ${layout} !items-stretch`}>
        <span />
        <span className="relative">
          <span className={`absolute inset-y-0 ${inset}`}>
            {[0, 50, 100].map((at) => (
              <span key={at} className="absolute inset-y-0 border-l border-[var(--doc-border)]" style={{ left: `${at}%` }} />
            ))}
          </span>
        </span>
      </div>
      <ul className="relative">
        {rows.map((row) => {
          const details = [...lines(row), ...(row.note ? [row.note] : [])];
          const className = `group relative h-9 w-full rounded-md text-left ${layout} ${FOCUS}`;
          const body = (
            <>
              <span className="truncate font-medium group-hover:text-[var(--doc-primary)]">{row.label}</span>
              <span className="relative h-full">
                <span className={`absolute inset-y-0 ${inset}`}>{plot(row)}</span>
              </span>
              <Tip title={row.label} lines={details} className="bottom-[calc(100%-4px)] right-0" />
            </>
          );
          const label = `${row.label}: ${details.join(', ')}`;
          return (
            <li key={row.id}>
              {row.href ? (
                <Link href={row.href} aria-label={label} className={className}>
                  {body}
                </Link>
              ) : row.onOpen ? (
                <button type="button" onClick={row.onOpen} aria-label={label} className={`${className} cursor-pointer`}>
                  {body}
                </button>
              ) : (
                <div tabIndex={0} role="img" aria-label={label} className={className}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div aria-hidden className={`h-6 ${layout} !items-end text-[11px] tabular-nums text-[var(--doc-muted)]`}>
        <span />
        <span className="relative h-4">
          <span className={`absolute inset-y-0 ${inset}`}>
            {[0, top / 2, top].map((tick, index) => (
              <span key={tick} className="absolute -translate-x-1/2" style={{ left: `${index * 50}%` }}>
                {tick}
              </span>
            ))}
          </span>
        </span>
      </div>
    </div>
  );
}

/** A ranking. With more than one series, each bar is split into its parts and the number is the total. */
export function BarChart({
  rows,
  series,
  empty = 'Nothing to show yet.',
}: {
  rows: Array<Row & { values: number[] }>;
  series: Series[];
  empty?: string;
}) {
  const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
  const max = Math.max(0, ...rows.map((row) => total(row.values)));
  if (max === 0) return <p className={EMPTY}>{empty}</p>;
  const top = axisTop(max);
  return (
    <>
      {series.length > 1 ? <Legend series={series} /> : null}
      <RowFrame
        rows={rows}
        top={top}
        lines={(row) => series.map((item, index) => `${item.label}: ${row.values[index]}`)}
        plot={(row) => (
          <>
            <span className="absolute left-0 top-1/2 flex h-4 -translate-y-1/2 gap-0.5" style={{ width: `${(total(row.values) / top) * 100}%` }}>
              {row.values.map((value, index) =>
                value > 0 ? (
                  <span
                    key={series[index].label}
                    className="h-full min-w-[2px] last:rounded-r-[4px]"
                    style={{ flex: `${value} 1 0`, background: series[index].color }}
                  />
                ) : null,
              )}
            </span>
            <span
              className="absolute top-1/2 ml-2 -translate-y-1/2 text-[12px] font-semibold tabular-nums"
              style={{ left: `${(total(row.values) / top) * 100}%` }}
            >
              {total(row.values)}
            </span>
          </>
        )}
      />
    </>
  );
}

/** Two amounts for each row, joined by a line, so the distance between them stands out. */
export function GapChart({
  rows,
  series,
  empty = 'Nothing to show yet.',
}: {
  rows: Array<Row & { values: [number, number] }>;
  series: [Series, Series];
  empty?: string;
}) {
  const max = Math.max(0, ...rows.flatMap((row) => row.values));
  if (max === 0) return <p className={EMPTY}>{empty}</p>;
  const top = axisTop(max);
  const at = (value: number) => `${(value / top) * 100}%`;
  return (
    <>
      <Legend series={series} />
      <RowFrame
        rows={rows}
        top={top}
        padded
        lines={(row) => series.map((item, index) => `${item.label}: ${row.values[index]}`)}
        plot={({ values }) => {
          const low = Math.min(...values);
          const high = Math.max(...values);
          return (
            <>
              <span
                className="absolute top-1/2 h-[3px] -translate-y-1/2 bg-[var(--doc-border-strong)]"
                style={{ left: at(low), width: `${((high - low) / top) * 100}%` }}
              />
              {values.map((value, index) => (
                <span
                  key={series[index].label}
                  className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${
                    low === high && index === 1 ? 'size-1.5' : 'size-3'
                  }`}
                  style={{ left: at(value), background: series[index].color }}
                />
              ))}
              {low !== high ? (
                <span className="absolute top-1/2 -translate-x-full -translate-y-1/2 pr-2.5 text-[12px] tabular-nums" style={{ left: at(low) }}>
                  {low}
                </span>
              ) : null}
              <span className="absolute top-1/2 -translate-y-1/2 pl-2.5 text-[12px] tabular-nums" style={{ left: at(high) }}>
                {high}
              </span>
            </>
          );
        }}
      />
    </>
  );
}

/** Groups in a fixed order, such as ages or weeks. */
export function ColumnChart({
  columns,
  series,
  empty = 'Nothing to show yet.',
}: {
  columns: Array<{ id: string; label: string; short: string; values: number[] }>;
  series: Series[];
  empty?: string;
}) {
  const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
  const max = Math.max(0, ...columns.map((column) => total(column.values)));
  if (max === 0) return <p className={EMPTY}>{empty}</p>;
  const top = axisTop(max);
  return (
    <>
      {series.length > 1 ? <Legend series={series} /> : null}
      <div className="mt-6 flex gap-2">
        <div aria-hidden className="relative h-44 w-7 shrink-0 text-right text-[11px] tabular-nums text-[var(--doc-muted)]">
          {[top, top / 2, 0].map((tick, index) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${index * 50}%` }}>
              {tick}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44">
            {[0, 50, 100].map((line) => (
              <span key={line} aria-hidden className="absolute inset-x-0 border-t border-[var(--doc-border)]" style={{ top: `${line}%` }} />
            ))}
            <ul className="absolute inset-0 flex">
              {columns.map((column, position) => {
                const sum = total(column.values);
                const lines = series.map((item, index) => `${item.label}: ${column.values[index]}`);
                return (
                  <li key={column.id} className="h-full min-w-0 flex-1">
                    <div
                      tabIndex={0}
                      role="img"
                      aria-label={`${column.label}: ${lines.join(', ')}`}
                      className={`group relative flex h-full items-end justify-center rounded-md ${FOCUS}`}
                    >
                      <span
                        className="flex w-3/5 max-w-[24px] flex-col-reverse gap-0.5 transition-opacity group-hover:opacity-80"
                        style={{ height: `${(sum / top) * 100}%` }}
                      >
                        {column.values.map((value, index) =>
                          value > 0 ? (
                            <span
                              key={series[index].label}
                              className="min-h-[2px] w-full last:rounded-t-[4px]"
                              style={{ flex: `${value} 1 0`, background: series[index].color }}
                            />
                          ) : null,
                        )}
                      </span>
                      {sum > 0 ? (
                        <span
                          className="absolute mb-1 text-[12px] font-semibold tabular-nums"
                          style={{ bottom: `${(sum / top) * 100}%` }}
                        >
                          {sum}
                        </span>
                      ) : null}
                      <Tip
                        title={column.label}
                        lines={lines}
                        className={`bottom-1/2 ${position < columns.length / 2 ? 'left-1/2' : 'right-1/2'}`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <ul aria-hidden className="mt-2 flex text-center text-[11px] leading-[14px] text-[var(--doc-muted)]">
            {columns.map((column, index) => (
              <li
                key={column.id}
                // On phones many names would run into each other, so every second one is left out.
                className={`min-w-0 flex-1 px-0.5 ${columns.length > 8 && (columns.length - index) % 2 === 0 ? 'max-sm:invisible' : ''}`}
              >
                {column.short}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

/** Parts of one total. The list beside it carries every number. */
export function RingChart({
  parts,
  unit,
  empty = 'Nothing to show yet.',
}: {
  parts: Array<Series & { value: number }>;
  /** What the total counts, such as "patients". */
  unit: string;
  empty?: string;
}) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  if (total === 0) return <p className={EMPTY}>{empty}</p>;
  const shown = parts.filter((part) => part.value > 0);
  const gap = shown.length > 1 ? 0.8 : 0;
  let start = 0;
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-5">
      <div className="relative mx-auto size-[168px] shrink-0 sm:mx-0">
        <svg aria-hidden viewBox="0 0 42 42" className="size-full -rotate-90">
          {shown.map((part) => {
            const share = (part.value / total) * 100;
            const from = start;
            start += share;
            return (
              <circle
                key={part.label}
                cx="21"
                cy="21"
                r="18"
                fill="none"
                pathLength={100}
                stroke={part.color}
                strokeWidth="5"
                strokeDasharray={`${Math.max(share - gap, 0.6)} 100`}
                strokeDashoffset={-from}
              >
                <title>{`${part.label}: ${part.value}`}</title>
              </circle>
            );
          })}
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[28px] font-semibold leading-none tabular-nums">{total}</span>
          <span className="mt-1 text-[12px] text-[var(--doc-muted)]">{unit}</span>
        </p>
      </div>
      <ul className="min-w-[210px] flex-1 divide-y divide-[var(--doc-border)] text-[13px]">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center gap-2.5 py-2.5">
            <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: part.color }} />
            <span className="min-w-0 flex-1">{part.label}</span>
            <span className="font-semibold tabular-nums">{part.value}</span>
            <span className="w-10 text-right tabular-nums text-[var(--doc-muted)]">{Math.round((part.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** How far along one goal is. */
export function GoalRing({
  value,
  target,
  label,
  className = 'size-14',
  children,
}: {
  value: number;
  target: number;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const share = Math.min(100, Math.max(0, (value / target) * 100));
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={value}
      className={`relative flex shrink-0 items-center justify-center ${className}`}
    >
      <svg aria-hidden viewBox="0 0 42 42" className="absolute inset-0 -rotate-90">
        <circle cx="21" cy="21" r="18.5" fill="none" stroke="var(--doc-border)" strokeWidth="4" />
        {share > 0 ? (
          <circle
            cx="21"
            cy="21"
            r="18.5"
            fill="none"
            pathLength={100}
            stroke="var(--doc-accent)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={`${share} 100`}
          />
        ) : null}
      </svg>
      <span className="relative">{children}</span>
    </span>
  );
}
