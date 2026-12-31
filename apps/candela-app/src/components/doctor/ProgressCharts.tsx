import {
  INSIGHT_MIN_SESSIONS,
  canCompare,
  insightDayLabel,
  measureChange,
  type GameLevel,
  type GameMeasure,
  type InsightProgress,
  type InsightVerdict,
  type MeasureChange,
} from '@candela/shared';
import { ArrowDownRight, ArrowUpDown, ArrowUpRight, Equal, Hourglass, Settings2, type LucideIcon } from 'lucide-react';
import { useId, useSyncExternalStore } from 'react';
import { SavePicture } from '@/components/shared/SaveButtons';
import { fileName } from '@/lib/report-pdf';
import { NAVY, Tip } from '@/components/super-admin/Charts';

export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]';
const DAY_MS = 86_400_000;

export const VERDICTS: Record<InsightVerdict, { label: string; help: string; icon: LucideIcon; tone: string }> = {
  better: {
    label: 'Better',
    help: 'More accurate or faster than before, and the other did not get worse.',
    icon: ArrowUpRight,
    tone: 'border-[var(--doc-success-border)] bg-[var(--doc-success-bg)] text-[var(--doc-success-text)]',
  },
  lower: {
    label: 'Lower',
    help: 'Less accurate or slower than before.',
    icon: ArrowDownRight,
    tone: 'border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] text-[var(--doc-warning-text)]',
  },
  mixed: {
    label: 'Mixed',
    help: 'Accuracy and speed moved in opposite directions.',
    icon: ArrowUpDown,
    tone: 'border-[var(--doc-border-strong)] bg-[var(--doc-surface-subtle)] text-[var(--doc-text)]',
  },
  settings: {
    label: 'Settings changed',
    help: 'The game was played with other settings before, so the two results cannot be compared directly.',
    icon: Settings2,
    tone: 'border-[var(--doc-primary-border)] bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]',
  },
  steady: {
    label: 'Steady',
    help: 'No clear change.',
    icon: Equal,
    tone: 'border-[var(--doc-border-strong)] bg-[var(--doc-surface-subtle)] text-[var(--doc-text)]',
  },
  few: {
    label: 'Too early to say',
    help: `Needs at least ${INSIGHT_MIN_SESSIONS} comparable sessions in this period and in the one before.`,
    icon: Hourglass,
    tone: 'border-[var(--doc-border)] bg-white text-[var(--doc-muted)]',
  },
};

export const plural = (value: number, word: string) => `${value} ${word}${value === 1 ? '' : 's'}`;
export const percent = (value: number | null) => (value == null ? '—' : `${Math.round(value)}%`);
export const seconds = (value: number | null) => (value == null ? '—' : `${value.toFixed(value < 10 ? 1 : 0)} s`);

export const measureFormat = ({ unit }: GameMeasure): ((value: number | null) => string) =>
  unit === '%' ? percent : unit === 's' ? seconds : (value) => (value == null ? '—' : value.toFixed(1));

/** With more days than this, the lines on the chart would hide the results. */
export const MARKS_SHOWN = 6;

/** The setting changes of one day together, as one line on the charts. */
export function settingMarks(level: GameLevel): Array<{ day: string; lines: string[] }> {
  const days = new Map<string, string[]>();
  for (const { day, label, before, now } of level.settingChanges) {
    days.set(day, [...(days.get(day) ?? []), `${label}: ${before} → ${now}`]);
  }
  return Array.from(days, ([day, lines]) => ({ day, lines }));
}

export const beforeAndNow = (before: string, now: string) => (before === '—' ? now : `${before} → ${now}`);

export function VerdictPill({ verdict }: { verdict: InsightVerdict }) {
  const { icon: Icon, label, help, tone } = VERDICTS[verdict];
  return (
    <span title={help} className={`inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] font-semibold ${tone}`}>
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {label}
    </span>
  );
}

/** The colour under a line says how it compares with the period before. The word is always written as well. */
const AREAS = {
  better: { word: 'Better than before', text: 'text-[var(--doc-success-text)]', color: '#059669', strength: 0.42 },
  same: { word: 'About the same as before', text: 'text-[var(--doc-success-text)]', color: '#059669', strength: 0.24 },
  worse: { word: 'Worse than before', text: 'text-[var(--doc-warning-text)]', color: '#e0a93a', strength: 0.5 },
  none: { word: 'Not compared', text: 'text-[var(--doc-muted)]', color: '#5f7ba6', strength: 0.2 },
};

/** Null when the two periods of this level cannot be compared. */
const changeIn = (verdict: InsightVerdict, values: Parameters<typeof measureChange>[0]): MeasureChange | null =>
  canCompare(verdict) ? measureChange(values) : null;

/** Strong at the top of the chart, almost clear at the bottom. */
function AreaGradient({ id, change, height }: { id: string; change: MeasureChange | null; height: number }) {
  const { color, strength } = AREAS[change ?? 'none'];
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={height}>
      <stop offset="0" stopColor={color} stopOpacity={strength} />
      <stop offset="1" stopColor={color} stopOpacity={0.04} />
    </linearGradient>
  );
}

/** What the colours under the lines mean. Not on phones, where each chart already names its own colour. */
export function ColourKey({ className = '' }: { className?: string }) {
  return (
    <ul aria-label="Colours under the lines" className={`flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--doc-muted)] max-sm:hidden ${className}`}>
      {[
        { area: AREAS.better, word: 'Better' },
        { area: AREAS.same, word: 'About the same' },
        { area: AREAS.worse, word: 'Worse' },
        { area: AREAS.none, word: 'Not compared' },
      ].map(({ area, word }) => (
        <li key={word} className="flex items-center gap-1.5">
          <AreaSwatch area={area} />
          {word}
        </li>
      ))}
    </ul>
  );
}

function AreaSwatch({ area }: { area: (typeof AREAS)[keyof typeof AREAS] }) {
  return <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: area.color, opacity: Math.min(1, area.strength * 1.9) }} />;
}

const useGradientId = () => `area-${useId().replace(/:/g, '')}`;

/** One session on a chart. `earlier` sessions used the old scoring and are never joined to newer ones. */
export interface ChartPoint {
  at: string;
  day: string;
  value: number | null;
  earlier: boolean;
}

interface DayPoint {
  day: string;
  value: number;
  sessions: number;
  earlier: boolean;
}

/** The average of each day that has a value, oldest first. */
function dayAverages(points: readonly ChartPoint[]): DayPoint[] {
  const groups = new Map<string, { day: string; earlier: boolean; values: number[] }>();
  for (const { day, earlier, value } of points) {
    if (value == null) continue;
    const key = `${day}|${earlier}`;
    const group = groups.get(key) ?? { day, earlier, values: [] };
    group.values.push(value);
    groups.set(key, group);
  }
  return Array.from(groups.values()).map(({ day, earlier, values }) => ({
    day,
    earlier,
    sessions: values.length,
    value: values.reduce((sum, value) => sum + value, 0) / values.length,
  }));
}

const PHONE = '(max-width: 639px)';

function usePhone(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(PHONE);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

/** One dot on a chart: one day, or on a phone a few days next to each other. */
interface Dot extends DayPoint {
  label: string;
  /** Where it stands on the time axis, in milliseconds. */
  at: number;
}

const middleOf = (day: string) => Date.parse(day) + DAY_MS / 2;
const dayDots = (points: DayPoint[]): Dot[] =>
  points.map((point) => ({ ...point, label: insightDayLabel(point.day), at: middleOf(point.day) }));

/** The width of the chart on a small phone, and the room one dot needs. */
const PHONE_PLOT = 270;
const PHONE_DOT = 14;

/** Joins days until the dots no longer touch. The two periods are never joined with each other. */
function phoneDots(points: DayPoint[], period: ChartPeriod): Dot[] {
  const start = Date.parse(period.previousFrom);
  const split = Date.parse(period.from);
  const end = Date.parse(period.to) + DAY_MS;
  const step = Math.ceil((PHONE_DOT * (end - start)) / DAY_MS / PHONE_PLOT) * DAY_MS;
  if (step <= DAY_MS) return dayDots(points);
  const groups = new Map<string, { at: number; days: DayPoint[] }>();
  for (const point of points) {
    const now = Date.parse(point.day) >= split;
    // Counted back from the end of the period, so that the newest dot always covers full days.
    const last = now ? end : split;
    const index = Math.floor((last - middleOf(point.day)) / step);
    const from = Math.max(now ? split : start, last - (index + 1) * step);
    const key = `${now}|${index}|${point.earlier}`;
    const group = groups.get(key) ?? { at: (from + last - index * step) / 2, days: [] };
    group.days.push(point);
    groups.set(key, group);
  }
  return Array.from(groups.values(), ({ at, days }) => {
    const sorted = days.slice().sort((a, b) => a.day.localeCompare(b.day));
    const [first, last] = [sorted[0], sorted[sorted.length - 1]];
    const sessions = days.reduce((sum, point) => sum + point.sessions, 0);
    return {
      day: first.day,
      earlier: first.earlier,
      sessions,
      value: days.reduce((sum, point) => sum + point.value * point.sessions, 0) / sessions,
      label: first === last ? insightDayLabel(first.day) : `${insightDayLabel(first.day)} to ${insightDayLabel(last.day)}`,
      at,
    };
  }).sort((a, b) => a.at - b.at);
}

/** What the dots on a `SessionChart` are. */
export function DotsNote({ report = false }: { report?: boolean }) {
  return usePhone() && !report
    ? 'Each dot is the average of a day with practice. In a long period, days next to each other share one dot.'
    : 'Pale dots are single sessions. The line joins the average of each day with practice.';
}

/** Two lines when the scoring was corrected in between, because those scores cannot be joined. */
const linesOf = <T extends DayPoint>(points: T[]) =>
  [points.filter((point) => point.earlier), points.filter((point) => !point.earlier)].filter((line) => line.length > 1);

export function Sparkline({ progress }: { progress: InsightProgress }) {
  const gradient = useGradientId();
  const { points: all, verdict, before, now } = progress;
  const points = dayAverages(all.map((point) => ({ ...point, value: point.accuracy }))).filter((point) => !point.earlier);
  if (points.length < 2) return null;
  const values = points.map((point) => point.value);
  // At least 20 points high, so that a small change does not look like a big one.
  const middle = (Math.min(...values) + Math.max(...values)) / 2;
  const half = Math.max(10, (Math.max(...values) - Math.min(...values)) / 2);
  const start = Date.parse(points[0].day);
  const span = Date.parse(points[points.length - 1].day) - start || 1;
  const x = (point: DayPoint) => 3 + ((Date.parse(point.day) - start) / span) * 100;
  const y = (point: DayPoint) => 16 - ((point.value - middle) / half) * 12;
  const last = points[points.length - 1];
  return (
    <svg aria-hidden viewBox="0 0 106 32" className="h-8 w-[106px]">
      <defs>
        <AreaGradient
          id={gradient}
          height={32}
          change={changeIn(verdict, { before: before.accuracy, now: now.accuracy, unit: '%', better: 'higher' })}
        />
      </defs>
      <polygon
        points={`${x(points[0])},32 ${points.map((point) => `${x(point)},${y(point)}`).join(' ')} ${x(last)},32`}
        fill={`url(#${gradient})`}
      />
      <polyline
        points={points.map((point) => `${x(point)},${y(point)}`).join(' ')}
        fill="none"
        stroke={NAVY}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={x(last)} cy={y(last)} r="3" fill={NAVY} />
    </svg>
  );
}

/** A round top for the axis, so that its middle is easy to read as well. */
const niceTop = (max: number) =>
  [1, 2, 4, 6, 10, 20, 30, 40, 60, 80, 100, 120].find((top) => max <= top) ?? Math.ceil(max / 60) * 60;

export interface ChartPeriod {
  previousFrom: string;
  from: string;
  to: string;
}

/** Every session as a pale dot, the average of each day as a line. The period before has a darker background. */
export function SessionChart({
  title,
  points: all,
  period,
  format,
  unit,
  full = false,
  marks = [],
  verdict,
  before,
  now,
  better,
  picture,
  report = false,
  headline = false,
}: {
  title: string;
  points: readonly ChartPoint[];
  period: ChartPeriod;
  format: (value: number | null) => string;
  unit: '%' | 's' | '';
  /** Always show the axis up to 100. */
  full?: boolean;
  /** Days on which something changed, drawn as an upright line. */
  marks?: ReadonlyArray<{ day: string; lines: string[] }>;
  verdict: InsightVerdict;
  /** The averages of the two periods, written above their part of the chart. */
  before: number | null;
  now: number | null;
  /** Null when neither direction is clearly good. */
  better: 'higher' | 'lower' | null;
  /** Adds a button that saves the chart as a picture, with this written above it. */
  picture?: string;
  /** In a report the chart looks the same on every device. */
  report?: boolean;
  /** The two averages in large type above the chart, and not again in its two parts. */
  headline?: boolean;
}) {
  const gradient = useGradientId();
  const phone = usePhone() && !report;
  const points = all.filter((point): point is ChartPoint & { value: number } => point.value != null);
  if (points.length === 0) return null;
  const averages = phone ? phoneDots(dayAverages(points), period) : dayDots(dayAverages(points));
  const top = full ? 100 : niceTop(Math.max(unit === '%' ? 10 : 0, ...points.map((point) => point.value)));
  const start = Date.parse(period.previousFrom);
  const total = Date.parse(period.to) - start + DAY_MS;
  const xAt = (at: number) => ((at - start) / total) * 100;
  const x = (day: string) => xAt(middleOf(day));
  const y = (value: number) => 100 - (Math.min(value, top) / top) * 100;
  const divider = ((Date.parse(period.from) - start) / total) * 100;
  const change = better ? changeIn(verdict, { before, now, unit, better }) : null;
  const area = AREAS[change ?? 'none'];
  const average = (value: number | null) => (value == null ? 'no average' : `average ${format(value)}`);
  const tick = (value: number) => `${value}${unit === 's' ? ' s' : unit}`;
  return (
    <figure className="mt-4">
      <figcaption className="flex flex-wrap items-center gap-x-2.5 text-[13px] font-semibold">
        {title}
        {headline ? (
          <span className="order-1 basis-full text-[24px] leading-8 tabular-nums max-sm:text-[22px]">
            {beforeAndNow(format(before), format(now))}
          </span>
        ) : null}
        <span className={`flex items-center gap-1.5 text-[12px] font-medium ${area.text}`}>
          <AreaSwatch area={area} />
          {area.word}
        </span>
        {better && !headline ? (
          <span className="text-[12px] font-normal text-[var(--doc-muted)]">
            {better === 'higher' ? 'Higher' : unit === 's' ? 'Shorter' : 'Lower'} is better
          </span>
        ) : null}
        {picture ? <span className={`ml-auto flex ${headline ? 'max-sm:hidden' : ''}`}><SavePicture name={fileName(picture, title, period.to)} heading={picture} label={`${title}, ${picture}`} /></span> : null}
      </figcaption>
      <div className="mt-2 flex pl-11 text-[12px] leading-[16px] text-[var(--doc-muted)]">
        {[
          { label: 'Period before', value: before, width: divider },
          { label: 'This period', value: now, width: 100 - divider },
        ].map(({ label, value, width }) => (
          <p key={label} className="min-w-0 pr-2" style={{ width: `${width}%` }}>
            <span className="block sm:inline">{label}</span>
            {headline ? null : (
              <>
                <span className="hidden sm:inline">: </span>
                <span className="font-semibold tabular-nums text-[var(--doc-text)]">{average(value)}</span>
              </>
            )}
          </p>
        ))}
      </div>
      <div className="mt-2.5 flex gap-2">
        <div aria-hidden className="relative h-32 w-9 shrink-0 text-right text-[11px] tabular-nums text-[var(--doc-muted)]">
          {[top, top / 2, 0].map((value, index) => (
            <span key={value} className="absolute right-0 -translate-y-1/2" style={{ top: `${index * 50}%` }}>
              {tick(value)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-32">
            <span aria-hidden className="absolute inset-y-0 left-0 bg-[var(--doc-surface-hover)]" style={{ width: `${divider}%` }} />
            {[0, 50, 100].map((line) => (
              <span key={line} aria-hidden className="absolute inset-x-0 border-t border-[var(--doc-border)]" style={{ top: `${line}%` }} />
            ))}
            {marks.map((mark) => (
              <span
                key={mark.day}
                tabIndex={0}
                role="img"
                aria-label={`${insightDayLabel(mark.day)}: ${mark.lines.join(', ')}`}
                className={`group absolute inset-y-0 flex w-3 -translate-x-1/2 justify-center ${FOCUS}`}
                style={{ left: `${x(mark.day)}%` }}
              >
                <span className="border-l-2 border-dashed border-[var(--doc-highlight)]" />
                <Tip
                  title={insightDayLabel(mark.day)}
                  lines={mark.lines}
                  className={`top-0 ${x(mark.day) < 50 ? 'left-full' : 'right-full'}`}
                />
              </span>
            ))}
            {points.map((point, index) => (
              <span
                key={`${point.at}|${index}`}
                aria-hidden
                className={`absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${report ? '' : 'max-sm:hidden'}`}
                style={{
                  left: `${x(point.day)}%`,
                  top: `${y(point.value)}%`,
                  ...(point.earlier ? { border: '1px solid #56719c' } : { background: '#9db0cc' }),
                }}
              />
            ))}
            <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <defs>
                <AreaGradient id={gradient} change={change} height={100} />
              </defs>
              {linesOf(averages)
                .filter((line) => !line[0].earlier)
                .map((line) => (
                  <polygon
                    key={line[0].day}
                    points={`${xAt(line[0].at)},100 ${line.map((point) => `${xAt(point.at)},${y(point.value)}`).join(' ')} ${xAt(line[line.length - 1].at)},100`}
                    fill={`url(#${gradient})`}
                  />
                ))}
              {linesOf(averages).map((line) => (
                <polyline
                  key={line[0].day}
                  points={line.map((point) => `${xAt(point.at)},${y(point.value)}`).join(' ')}
                  fill="none"
                  // Written out, because a saved picture does not know the named colours.
                  stroke={line[0].earlier ? '#9db0cc' : '#2c3e5c'}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            {averages.map((point) => {
              const lines = [
                `${title}: ${format(point.value)}`,
                plural(point.sessions, 'session'),
                ...(point.earlier ? ['Earlier scoring'] : []),
              ];
              return (
                <span
                  key={`${point.day}|${point.earlier}`}
                  tabIndex={0}
                  role="img"
                  aria-label={`${point.label}: ${lines.join(', ')}`}
                  className={`group absolute flex size-5 max-sm:w-3.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full hover:z-10 ${FOCUS}`}
                  style={{ left: `${xAt(point.at)}%`, top: `${y(point.value)}%` }}
                >
                  <span
                    className="size-2 rounded-full ring-2 ring-white"
                    style={point.earlier ? { background: '#ffffff', border: '1.5px solid #56719c' } : { background: NAVY }}
                  />
                  <Tip
                    title={point.label}
                    lines={lines}
                    className={`bottom-full ${xAt(point.at) < 50 ? 'left-1/2' : 'right-1/2'}`}
                  />
                </span>
              );
            })}
          </div>
          <div aria-hidden className="relative mt-2 h-4 text-[11px] text-[var(--doc-muted)]">
            <span className="absolute left-0">{insightDayLabel(period.previousFrom)}</span>
            <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${divider}%` }}>
              {insightDayLabel(period.from)}
            </span>
            <span className="absolute right-0">{insightDayLabel(period.to)}</span>
          </div>
        </div>
      </div>
    </figure>
  );
}
