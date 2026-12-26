'use client';

import { useState } from 'react';
import s from './Landing.module.css';

/** Invented numbers, always shown with the "Sample data" label. */
const SESSIONS = [
  { day: '2 Dec', accuracy: 64, reaction: 1.62 },
  { day: '4 Dec', accuracy: 69, reaction: 1.55 },
  { day: '6 Dec', accuracy: 67, reaction: 1.58 },
  { day: '9 Dec', accuracy: 74, reaction: 1.41 },
  { day: '11 Dec', accuracy: 78, reaction: 1.33 },
  { day: '14 Dec', accuracy: 76, reaction: 1.36 },
  { day: '17 Dec', accuracy: 83, reaction: 1.21 },
  { day: '20 Dec', accuracy: 86, reaction: 1.14 },
];

const TAPS = [
  { label: 'Correct', count: 43, color: '#60A5FA' },
  { label: 'Wrong taps', count: 3, color: '#F59E0B' },
  { label: 'Misses', count: 2, color: '#94A3B8' },
  { label: 'Timeouts', count: 2, color: '#475569' },
];

const W = 560;
const H = 190;
const LEFT = 60;
const RIGHT = 14;
const TOP = 16;
const BOTTOM = 34;

function Trend({
  title,
  hint,
  values,
  min,
  max,
  ticks,
  format,
  active,
  onActive,
}: {
  title: string;
  hint: string;
  values: number[];
  min: number;
  max: number;
  ticks: number[];
  format: (value: number) => string;
  active: number;
  onActive: (index: number) => void;
}) {
  const x = (i: number) => LEFT + (i * (W - LEFT - RIGHT)) / (values.length - 1);
  const y = (v: number) => TOP + ((max - v) / (max - min)) * (H - TOP - BOTTOM);
  return (
    <figure className={s.trend}>
      <figcaption>
        <span className={s.trendTitle}>{title}</span>
        <span className={s.trendValue}>{format(values[active])}</span>
        <span className={s.trendHint}>
          {SESSIONS[active].day} · {hint}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${title}, sample data: from ${format(values[0])} to ${format(values[values.length - 1])} over ${values.length} sessions`}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const at = ((event.clientX - box.left) / box.width) * W;
          const index = Math.round(((at - LEFT) / (W - LEFT - RIGHT)) * (values.length - 1));
          onActive(Math.min(values.length - 1, Math.max(0, index)));
        }}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(tick)} y2={y(tick)} stroke="#24324C" />
            <text x={LEFT - 8} y={y(tick)} textAnchor="end" dominantBaseline="central" fontSize="15" fill="#94A3B8">
              {format(tick)}
            </text>
          </g>
        ))}
        <line x1={x(active)} x2={x(active)} y1={TOP} y2={H - BOTTOM} stroke="#64748B" strokeDasharray="3 4" />
        <polyline
          points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
          fill="none"
          stroke="#60A5FA"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {values.map((v, i) => (
          <circle
            key={i}
            cx={x(i)}
            cy={y(v)}
            r={i === active ? 7 : 4.5}
            fill={i === active ? '#A7F3D0' : '#60A5FA'}
            stroke="#0B1428"
            strokeWidth="2"
          />
        ))}
        {[0, values.length - 1].map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i ? 'end' : 'start'} fontSize="15" fill="#94A3B8">
            {SESSIONS[i].day}
          </text>
        ))}
      </svg>
    </figure>
  );
}

export function ProgressPanel() {
  const [active, setActive] = useState(SESSIONS.length - 1);
  const total = TAPS.reduce((sum, tap) => sum + tap.count, 0);
  return (
    <div className={s.panel}>
      <div className={s.panelHead}>
        <p>
          <strong>Rotatory Wheel</strong> · Uppercase
        </p>
        <span className={s.sampleTag}>Sample data</span>
      </div>
      <div className={s.trends}>
        <Trend
          title="Accuracy"
          hint="higher is better"
          values={SESSIONS.map((d) => d.accuracy)}
          min={50}
          max={100}
          ticks={[50, 75, 100]}
          format={(v) => `${v}%`}
          active={active}
          onActive={setActive}
        />
        <Trend
          title="Reaction time"
          hint="lower is faster"
          values={SESSIONS.map((d) => d.reaction)}
          min={1}
          max={2}
          ticks={[1, 1.5, 2]}
          format={(v) => `${v.toFixed(v % 0.5 === 0 ? 1 : 2)} s`}
          active={active}
          onActive={setActive}
        />
      </div>
      <div className={s.taps}>
        <p className={s.trendTitle}>What happened in the latest session</p>
        <div aria-hidden className={s.tapBar}>
          {TAPS.map((tap) => (
            <span key={tap.label} style={{ flexGrow: tap.count / total, background: tap.color }} />
          ))}
        </div>
        <ul>
          {TAPS.map((tap) => (
            <li key={tap.label}>
              <span aria-hidden style={{ background: tap.color }} />
              {tap.label} <strong>{tap.count}</strong>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
