'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  RECORD_TREND_MIN,
  buildRecordPlot,
  formatRecordValue,
  recordFieldName,
  type RecordEntry,
  type RecordGraph,
  type RecordGraphX,
  type RecordPoint,
  type RecordSheetDefinition,
} from '@candela/shared';
import { formatDay } from './records-api';
import styles from './records.module.css';

/** Fixed order, checked for colour-blind separation. Identity is also in the legend and tooltip. */
const SERIES_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
const HEIGHT = 260;
const PAD = { top: 16, right: 20, bottom: 56, left: 56 };
const DAY_MS = 86_400_000;

function niceTicks(min: number, max: number, count = 5): number[] {
  const raw = (max - min || 1) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= raw) ?? power * 10;
  const ticks: number[] = [];
  for (let n = Math.ceil(min / step - 1e-9); n * step <= max + step * 1e-9; n += 1) {
    ticks.push(Number((n * step).toPrecision(12)));
  }
  return ticks;
}

interface Props {
  definition: RecordSheetDefinition;
  graph: RecordGraph;
  entries: RecordEntry[];
}

export function RecordGraphCard({ definition, graph, entries }: Props) {
  const [x, setX] = useState<RecordGraphX>(graph.x);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<{ visit: number; x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const selectId = useId();

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const plot = useMemo(() => buildRecordPlot(definition, graph, entries, x), [definition, graph, entries, x]);
  const type = x.startsWith('field:') ? 'scatter' : graph.type;
  const points = plot.series.flatMap((series) => series.points);
  const unit = plot.series[0]?.field.unit;
  const xField = x.startsWith('field:') ? definition.fields.find((field) => field.id === x.slice(6)) : undefined;

  // One shared target only: several different ranges on one graph could not be told apart.
  const first = plot.series[0]?.field;
  const target =
    graph.showTarget &&
    graph.view === 'value' &&
    first &&
    (first.targetMin !== undefined || first.targetMax !== undefined) &&
    plot.series.every(({ field }) => field.targetMin === first.targetMin && field.targetMax === first.targetMax)
      ? { min: first.targetMin, max: first.targetMax }
      : null;

  const ys = [
    ...points.map((point) => point.y),
    ...(type === 'bar' || graph.view === 'change' ? [0] : []),
    ...[target?.min, target?.max].filter((value): value is number => value !== undefined),
  ];
  const low = Math.min(...ys);
  const high = Math.max(...ys);
  const room = (high - low || Math.abs(high) || 1) * 0.1;
  // Results outside the chosen axis still have to be seen, so the axis grows to fit them.
  const yMin = Math.min(graph.yMin ?? (low >= 0 && low - room < 0 ? 0 : low - (type === 'bar' && low >= 0 ? 0 : room)), low);
  const yMax = Math.max(graph.yMax ?? high + room, high);

  const xs = [...points.map((point) => point.x), ...plot.unfinished.map((item) => item.x)];
  const xLow = Math.min(...xs);
  const xHigh = Math.max(...xs);
  const xRoom = xHigh === xLow ? 1 : type === 'bar' && x === 'visit' ? 0.6 : (xHigh - xLow) * 0.04;
  const inner = { width: width - PAD.left - PAD.right, height: HEIGHT - PAD.top - PAD.bottom };
  const sx = (value: number) => PAD.left + ((value - xLow + xRoom) / (xHigh - xLow + xRoom * 2)) * inner.width;
  const sy = (value: number) => PAD.top + inner.height - ((value - yMin) / (yMax - yMin || 1)) * inner.height;

  const xTicks = (() => {
    if (points.length === 0) return [];
    const most = Math.max(2, Math.floor(inner.width / 72));
    if (x === 'visit') {
      const dates = new Map<number, string>();
      points.forEach((point) => dates.set(point.x, point.date));
      plot.unfinished.forEach((item) => dates.set(item.x, item.date));
      const all = Array.from(dates).sort((a, b) => a[0] - b[0]);
      const every = Math.ceil(all.length / most);
      return all
        .filter((_, index) => index % every === 0)
        .map(([at, date]) => ({ at, label: `Visit ${at}`, sub: formatDay(date, false) }));
    }
    if (x === 'date') {
      if (xHigh === xLow) return [{ at: xLow, label: formatDay(new Date(xLow * DAY_MS).toISOString().slice(0, 10)), sub: '' }];
      const count = Math.min(most, 6, Math.round(xHigh - xLow) + 1);
      return Array.from({ length: count }, (_, index) => {
        const at = Math.round(xLow + ((xHigh - xLow) * index) / (count - 1));
        const date = new Date(at * DAY_MS).toISOString().slice(0, 10);
        return { at, label: formatDay(date, false), sub: date.slice(0, 4) };
      });
    }
    return niceTicks(xLow, xHigh === xLow ? xLow + 1 : xHigh, Math.min(most, 6))
      .filter((at) => at <= xHigh + xRoom)
      .map((at) => ({ at, label: String(at), sub: '' }));
  })();

  const defaultXLabel =
    x === 'visit' ? '' : x === 'date' ? '' : x === 'weeks' ? 'Weeks since first test' : xField
      ? `${recordFieldName(xField)}${xField.unit ? ` (${xField.unit})` : ''}`
      : '';
  const xLabel = x === graph.x ? graph.xLabel ?? defaultXLabel : defaultXLabel;
  const yLabel =
    graph.yLabel ?? (graph.view === 'change' ? `Change from first${unit ? ` (${unit})` : ''}` : unit ?? '');

  const barSlot = (() => {
    if (type !== 'bar') return 0;
    const spots = Array.from(new Set(points.map((point) => sx(point.x)))).sort((a, b) => a - b);
    const gap = Math.min(...spots.slice(1).map((value, index) => value - spots[index]), 96);
    return Math.max(3, Math.min(24, (gap * 0.75) / plot.series.length));
  })();

  const visits = Array.from(new Set(points.map((point) => point.visit)));
  const hovered = hover
    ? plot.series.flatMap((series, index) => {
        const point = series.points.find((item) => item.visit === hover.visit);
        return point ? [{ series, point, color: SERIES_COLORS[index % SERIES_COLORS.length] }] : [];
      })
    : [];

  function onMove(event: React.PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    let best: { point: RecordPoint; distance: number } | null = null;
    for (const point of points) {
      const dx = sx(point.x) - px;
      const distance = type === 'scatter' ? Math.hypot(dx, sy(point.y) - py) : Math.abs(dx);
      if (!best || distance < best.distance) best = { point, distance };
    }
    setHover(
      best && best.distance < (type === 'scatter' ? 40 : 80)
        ? { visit: best.point.visit, x: sx(best.point.x), y: sy(best.point.y) }
        : null,
    );
  }

  const early = plot.series.some((series) => series.trend?.early);
  const otherUnitNote =
    plot.otherUnitCount > 0 &&
    `${plot.otherUnitCount} ${plot.otherUnitCount === 1 ? 'result was' : 'results were'} saved in another unit and ${
      plot.otherUnitCount === 1 ? 'is' : 'are'
    } not on this graph. The table shows ${plot.otherUnitCount === 1 ? 'it' : 'them'}.`;
  const notes = [
    points.some((point) => point.longGap) && type === 'line' && 'Dashed line: a long gap between tests.',
    points.some((point) => point.approximate) && type !== 'bar' && 'Hollow dot: approximate date.',
    plot.unfinished.length > 0 && '× Missed or not completed.',
    graph.showTrend &&
      type !== 'scatter' &&
      (plot.series.some((series) => series.trend)
        ? early
          ? 'Dotted line: early trend, from only a few results.'
          : 'Dotted line: trend.'
        : `A trend appears after ${RECORD_TREND_MIN} results.`),
    otherUnitNote,
  ].filter(Boolean);

  return (
    <figure className="min-w-0 rounded-[13px] border border-[var(--doc-border)] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-[15px] font-semibold">{graph.title}</figcaption>
        <div className="flex items-center gap-2">
          <label htmlFor={selectId} className="text-[12px] text-[var(--doc-muted)]">
            X axis
          </label>
          <select
            id={selectId}
            value={x}
            onChange={(event) => {
              setX(event.target.value as RecordGraphX);
              setHover(null);
            }}
            className={`${styles.input} !min-h-0 !w-auto max-w-[190px] !py-1.5 !text-[13px]`}
          >
            <option value="visit">Visit number</option>
            <option value="date">Date</option>
            <option value="weeks">Weeks since start</option>
            {definition.fields
              .filter((field) => field.type === 'number')
              .map((field) => (
                <option key={field.id} value={`field:${field.id}`}>
                  {recordFieldName(field)}
                </option>
              ))}
          </select>
        </div>
      </div>

      {plot.series.length > 1 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--doc-muted)]">
          {plot.series.map((series, index) => (
            <li key={series.field.id} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: SERIES_COLORS[index % SERIES_COLORS.length] }} />
              {series.label}
            </li>
          ))}
        </ul>
      )}

      <div ref={box} className="relative mt-3">
        {points.length === 0 ? (
          <p className="flex h-[140px] items-center justify-center text-center text-[13px] text-[var(--doc-muted)]">
            {otherUnitNote || 'No results to show on this graph yet.'}
          </p>
        ) : (
          <svg
            width={width}
            height={HEIGHT}
            viewBox={`0 0 ${width} ${HEIGHT}`}
            role="img"
            aria-label={`${graph.title}. ${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}. The same values are in the results table.`}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            className="block max-w-full touch-pan-y"
          >
            {niceTicks(yMin, yMax).map((tick) => (
              <g key={tick}>
                <line x1={PAD.left} x2={width - PAD.right} y1={sy(tick)} y2={sy(tick)} stroke="#e8eaf0" />
                <text x={PAD.left - 8} y={sy(tick) + 4} textAnchor="end" fontSize={11} fill="#5c647d">
                  {tick}
                </text>
              </g>
            ))}
            {xTicks.map((tick) => (
              <text key={tick.at} x={sx(tick.at)} y={HEIGHT - PAD.bottom + 18} textAnchor="middle" fontSize={11} fill="#5c647d">
                {tick.label}
                {tick.sub && (
                  <tspan x={sx(tick.at)} dy={14}>
                    {tick.sub}
                  </tspan>
                )}
              </text>
            ))}
            {xLabel && (
              <text x={PAD.left + inner.width / 2} y={HEIGHT - 4} textAnchor="middle" fontSize={12} fill="#5c647d">
                {xLabel}
              </text>
            )}
            {yLabel && (
              <text
                transform={`translate(13 ${PAD.top + inner.height / 2}) rotate(-90)`}
                textAnchor="middle"
                fontSize={12}
                fill="#5c647d"
              >
                {yLabel}
              </text>
            )}

            {target?.min !== undefined && target?.max !== undefined && (
              <rect
                x={PAD.left}
                width={inner.width}
                y={sy(target.max)}
                height={Math.max(0, sy(target.min) - sy(target.max))}
                fill="#5c647d"
                opacity={0.08}
              />
            )}
            {target &&
              ([['min', target.min], ['max', target.max]] as const).map(([edge, value]) =>
                value === undefined ? null : (
                  <g key={edge}>
                    <line
                      x1={PAD.left}
                      x2={width - PAD.right}
                      y1={sy(value)}
                      y2={sy(value)}
                      stroke="#5c647d"
                      strokeWidth={1.5}
                      strokeDasharray="6 4"
                    />
                    <text
                      x={PAD.left + 4}
                      y={sy(value) + (edge === 'min' ? 13 : -5)}
                      fontSize={11}
                      fill="#5c647d"
                      stroke="#ffffff"
                      strokeWidth={3}
                      paintOrder="stroke"
                    >
                      {edge === 'min' ? 'Target from' : 'Target up to'} {formatRecordValue(first, value)}
                    </text>
                  </g>
                ),
              )}

            {plot.unfinished.map((item) => (
              <text key={`${item.x}`} x={sx(item.x)} y={HEIGHT - PAD.bottom - 4} textAnchor="middle" fontSize={14} fill="#5c647d">
                ×
                <title>{`${formatDay(item.date)}: ${item.status === 'missed' ? 'missed' : 'not completed'}${item.reason ? ` (${item.reason})` : ''}`}</title>
              </text>
            ))}

            {hover && type !== 'scatter' && (
              <line x1={hover.x} x2={hover.x} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="#858ca4" />
            )}

            {plot.series.map((series, index) => {
              const color = SERIES_COLORS[index % SERIES_COLORS.length];
              return (
                <g key={series.field.id}>
                  {type === 'line' &&
                    series.points.slice(1).map((point, at) => (
                      <line
                        key={point.visit}
                        x1={sx(series.points[at].x)}
                        y1={sy(series.points[at].y)}
                        x2={sx(point.x)}
                        y2={sy(point.y)}
                        stroke={color}
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeDasharray={point.longGap ? '5 6' : undefined}
                      />
                    ))}
                  {series.trend && type !== 'scatter' && (
                    <line
                      x1={sx(series.trend.from.x)}
                      y1={sy(series.trend.from.y)}
                      x2={sx(series.trend.to.x)}
                      y2={sy(series.trend.to.y)}
                      stroke={color}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeDasharray="0.1 6"
                    />
                  )}
                  {series.points.map((point) =>
                    type === 'bar' ? (
                      <rect
                        key={point.visit}
                        x={sx(point.x) + (index - plot.series.length / 2) * barSlot + 1}
                        width={Math.max(2, barSlot - 2)}
                        y={Math.min(sy(point.y), sy(0))}
                        height={Math.max(1, Math.abs(sy(point.y) - sy(0)))}
                        rx={2}
                        fill={color}
                      />
                    ) : (
                      <circle
                        key={point.visit}
                        cx={sx(point.x)}
                        cy={sy(point.y)}
                        r={hover?.visit === point.visit ? 6 : 4.5}
                        fill={point.approximate ? '#ffffff' : color}
                        stroke={point.approximate ? color : '#ffffff'}
                        strokeWidth={2}
                      />
                    ),
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {hover && hovered.length > 0 && (
          <div
            className="pointer-events-none absolute z-10 w-max max-w-[230px] rounded-[10px] border border-[var(--doc-border)] bg-white px-3 py-2 text-[12px] shadow-lg"
            style={{
              top: Math.max(0, Math.min(hover.y - 20, HEIGHT - 120)),
              ...(hover.x > width / 2 ? { right: width - hover.x + 12 } : { left: hover.x + 12 }),
            }}
          >
            <p className="font-semibold">
              Visit {hover.visit} · {formatDay(hovered[0].point.date)}
              {hovered[0].point.approximate ? ' (approx.)' : ''}
            </p>
            {xField && (
              <p className="mt-1 text-[var(--doc-muted)]">
                {recordFieldName(xField)}: {formatRecordValue(xField, hovered[0].point.x)}
              </p>
            )}
            {hovered.map(({ series, point, color }) => (
              <p key={series.field.id} className="mt-1 flex items-center gap-1.5">
                <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />
                <span>
                  <strong>
                    {graph.view === 'change' && point.y > 0 ? '+' : ''}
                    {formatRecordValue(series.field, point.y)}
                  </strong>{' '}
                  {series.label}
                </span>
              </p>
            ))}
            {hovered[0].point.gapDays !== null && (
              <p className="mt-1 text-[var(--doc-muted)]">
                {hovered[0].point.gapDays} {hovered[0].point.gapDays === 1 ? 'day' : 'days'} after the previous test
              </p>
            )}
          </div>
        )}
      </div>

      {notes.length > 0 && points.length > 0 && (
        <p className="mt-2 text-[12px] leading-relaxed text-[var(--doc-muted)]">{notes.join(' ')}</p>
      )}
    </figure>
  );
}
