import type { CSSProperties } from 'react';
import flameStyles from './Flame.module.css';
import glass from './GlassPanel.module.css';

/** Up to this many Sparks have a flame each. Above it, the flames show the share who practised. */
const MAX_FLAMES = 20;

const WIDTH = 190;
const HEIGHT = 132;
/** The same "random" number from 0 to 1 for the same flame, so the picture never jumps. */
const scatter = (index: number, salt: number) => {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
};

/** The number of columns with the largest flames. A last row with gaps counts against it. */
function flameGrid(count: number) {
  const grids = Array.from({ length: count }, (_, index) => {
    const columns = index + 1;
    const rows = Math.ceil(count / columns);
    const [cellWidth, cellHeight] = [WIDTH / columns, HEIGHT / rows];
    const size = Math.min(cellWidth / 34, cellHeight / 38, 1.7);
    return {
      columns,
      rows,
      cellWidth,
      cellHeight,
      size,
      score: size - (columns * rows - count) * 0.03,
    };
  });
  return grids.reduce((best, grid) => (grid.score > best.score ? grid : best));
}

interface Flame {
  x: number;
  y: number;
  height: number;
  lit: boolean;
  /** Everything a flame lights up gets the same pace and starting point, so it moves with that flame. */
  pace: CSSProperties;
}

/** Where each flame stands and how it burns. */
export function flamePicture(total: number, lit: number | null) {
  const count = Math.min(total, MAX_FLAMES);
  if (count === 0) return null;
  let burning = lit ?? 0;
  if (total > MAX_FLAMES) {
    burning = Math.round((burning / total) * count);
    // Nobody and everybody are only shown when that is exactly so.
    if (lit) burning = Math.max(burning, 1);
    if (lit !== null && lit < total) burning = Math.min(burning, count - 1);
  }
  const { columns, rows, cellWidth, cellHeight, size } = flameGrid(count);
  const lightOrder = Array.from({ length: count }, (_, index) => index).sort((a, b) => scatter(a, 3) - scatter(b, 3));
  const alight = new Set(lightOrder.slice(0, burning));
  const flames = Array.from({ length: count }, (_, index): Flame => {
    const row = Math.floor(index / columns);
    const inRow = row === rows - 1 ? count - row * columns : columns;
    const isLit = alight.has(index);
    return {
      x: WIDTH / 2 + ((index % columns) - (inRow - 1) / 2) * cellWidth + (scatter(index, 2) - 0.5) * cellWidth * 0.22,
      y: (row + 0.5) * cellHeight + (scatter(index, 4) - 0.5) * cellHeight * 0.24,
      height: size * (0.82 + scatter(index, 1) * 0.18) * 34,
      lit: isLit,
      // Each has its own, so they do not move as one. A cold flame is held still at one moment.
      pace: isLit
        ? {
            animationDelay: `${(-2 * scatter(index, 5)).toFixed(2)}s`,
            animationDuration: `${(1.7 + scatter(index, 6) * 0.7).toFixed(2)}s`,
          }
        : { backgroundPositionX: `${(Math.floor(scatter(index, 5) * 47) / 46) * 100}%` },
    };
  });
  return { flames, floor: Math.min(HEIGHT, Math.max(...flames.map(({ y, height }) => y + height / 2))), share: burning / count };
}

type FlamePicture = ReturnType<typeof flamePicture>;

const place = ({ x, y, height }: Flame): CSSProperties => ({
  left: `${(x / WIDTH) * 100}%`,
  top: `${(y / HEIGHT) * 100}%`,
  height: `${(height / HEIGHT) * 100}%`,
});

/** The place of a flame in the light along the top, which is 70px longer on the left and 12px on the right. */
const across = ({ x }: Flame) => `calc(70px + (100% - 82px) * ${(x / WIDTH).toFixed(3)})`;

/** One flame for each Spark, lit when they practised this week. The text beside it says the same in words. */
export function Flames({ picture }: { picture: FlamePicture }) {
  if (!picture) return null;
  const { flames, floor } = picture;
  return (
    <span aria-hidden className="relative h-[132px] min-w-0 max-w-[210px] flex-1">
      {flames.map((flame, index) => (
        <span key={index} className="absolute aspect-[500/690] -translate-x-1/2 -translate-y-1/2" style={place(flame)}>
          {flame.lit ? <span className={glass.glow} style={flame.pace} /> : null}
          <span className={`${flame.lit ? flameStyles.flame : flameStyles.unlit} absolute inset-0`} style={flame.pace} />
        </span>
      ))}
      {/* Only light, never the shape of a flame: a copy looks like one more Spark. */}
      <span className={glass.topRim}>
        {flames.map((flame, index) => {
          const near = 1 - flame.y / HEIGHT;
          return flame.lit && near > 0.4 ? (
            <span key={index} className={glass.topSpot} style={{ left: across(flame), opacity: near }}>
              <span className={glass.rimLight} style={flame.pace} />
            </span>
          ) : null;
        })}
      </span>
      {flames.map((flame, index) =>
        flame.lit && floor - flame.y < flame.height ? (
          <span key={index} className={glass.pool} style={{ left: `${(flame.x / WIDTH) * 100}%`, top: `${(floor / HEIGHT) * 100}%` }}>
            <span className={glass.poolLight} style={flame.pace} />
          </span>
        ) : null,
      )}
    </span>
  );
}

/** Space above the flames inside the panel, in pixels. */
const FLAMES_TOP = 8;

/** What the flames do to the glass: they warm it and colour the rim beside them. */
export function GlassLight({ picture }: { picture: FlamePicture }) {
  if (!picture) return null;
  const { flames, share } = picture;
  const nearEdge = flames.map((flame, index) => ({ flame, index, near: (flame.x / WIDTH) ** 2 }));
  return (
    <span aria-hidden>
      {share > 0 ? <span className={glass.warmth} style={{ opacity: 0.4 + share * 0.6 }} /> : null}
      <span className={glass.warmRim}>
        {nearEdge.map(({ flame, index, near }) =>
          flame.lit && near > 0.12 ? (
            <span key={index} className={glass.rimSpot} style={{ top: FLAMES_TOP + flame.y, opacity: Math.min(1, near * 1.3) }}>
              <span className={glass.rimLight} style={flame.pace} />
            </span>
          ) : null,
        )}
      </span>
    </span>
  );
}
