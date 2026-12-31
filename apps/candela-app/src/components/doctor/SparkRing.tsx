'use client';

const SIZE = 140;
const STROKE = 20;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;
const GAP = 3;
/** With more Sparks than this, slices of one colour are drawn as one. */
const SLICES_SHOWN = 40;

export interface RingGroup<T extends string> {
  value: T;
  color: string;
  count: number;
}

/**
 * A pie chart with one slice for each Spark, in the colour of its group. Tapping a slice chooses the
 * group. The buttons next to it say the same in words, so screen readers skip the ring.
 */
export function SparkRing<T extends string>({
  groups,
  chosen,
  onChoose,
  count,
  detail,
}: {
  groups: RingGroup<T>[];
  /** The other groups fade. Null for none. */
  chosen: T | null;
  onChoose: (value: T) => void;
  /** In the middle, in large type. */
  count: number;
  /** One or two short lines below it. */
  detail: string[];
}) {
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  let start = 0;
  const slices = groups.flatMap((group) => {
    const size = total > SLICES_SHOWN ? group.count : 1;
    return Array.from({ length: group.count / size || 0 }, () => {
      const slice = { ...group, start, size };
      start += size;
      return slice;
    });
  });
  const unit = LENGTH / total;
  const gap = slices.length === 1 ? 0 : Math.min(GAP, (LENGTH / slices.length) * 0.2);
  return (
    <div aria-hidden className="relative size-[140px] shrink-0">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full -rotate-90">
        {slices.map((slice) => (
          <circle
            key={slice.start}
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={slice.color}
            strokeWidth={STROKE}
            // A very small group still gets a visible slice.
            strokeDasharray={`${Math.max(slice.size * unit - gap, 1.5)} ${LENGTH}`}
            strokeDashoffset={-slice.start * unit}
            pointerEvents="stroke"
            onClick={() => onChoose(slice.value)}
            className={`cursor-pointer transition-opacity duration-200 motion-reduce:transition-none ${
              chosen !== null && chosen !== slice.value ? 'opacity-25' : ''
            }`}
          />
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[28px] font-semibold leading-8 tabular-nums">{count}</span>
        {detail.map((line) => (
          <span key={line} className="text-[12px] leading-4 text-[var(--doc-muted)]">
            {line}
          </span>
        ))}
      </div>
    </div>
  );
}
