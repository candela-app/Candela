import React from 'react';
import { BLINK_RINGS, BLINK_ZONES, type BlinkSpotSummary } from '@candela/shared';

const TITLE = { left: 'Left', center: 'Center', right: 'Right' } as const;
const RING = { near: 'Near', middle: 'Middle', far: 'Far' } as const;

/** Blinks caught, or blinks needed before the tap, by side and distance. Every cell carries its own numbers, so shade is never the only cue. */
export function PeripheralBlinkMap({ spots, tone }: { spots: BlinkSpotSummary[]; tone: 'dark' | 'light' }) {
  const zones = BLINK_ZONES.filter((zone) => spots.some((spot) => spot.zone === zone));
  const rings = BLINK_RINGS.filter((ring) => spots.some((spot) => spot.ring === ring));
  if (zones.length === 0) return null;
  const dark = tone === 'dark';
  const untilTapped = spots.some((spot) => spot.avgBlinks != null);
  return (
    <table className={`w-full border-separate border-spacing-1 text-[13px] ${dark ? 'text-gray-300' : 'text-gray-600'}`}>
      <caption className={`mb-1 text-left text-[13px] font-semibold ${dark ? 'text-white' : 'text-gray-900'}`}>
        {untilTapped
          ? 'Average blinks before the tap, by side and distance from the center'
          : 'Blinks caught by side and distance from the center'}
      </caption>
      <thead>
        <tr>
          <td />
          {rings.map((ring) => (
            <th key={ring} scope="col" className="py-1 font-medium">
              {RING[ring]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {zones.map((zone) => (
          <tr key={zone}>
            <th scope="row" className="pr-2 text-left font-medium">
              {TITLE[zone]}
            </th>
            {rings.map((ring) => {
              const spot = spots.find((item) => item.zone === zone && item.ring === ring);
              // Darker is better in both versions: more caught, or fewer blinks needed.
              const rate = !spot ? 0 : spot.avgBlinks != null ? 1 / spot.avgBlinks : spot.caught / spot.shown;
              return (
                <td
                  key={ring}
                  className={`rounded-lg px-2 py-2 text-center font-semibold tabular-nums ${dark ? 'text-white' : 'text-gray-900'}`}
                  style={{
                    backgroundColor: dark
                      ? `rgba(99, 102, 241, ${0.12 + rate * 0.5})`
                      : `rgba(99, 102, 241, ${0.06 + rate * 0.32})`,
                  }}
                >
                  {!spot ? '–' : (spot.avgBlinks ?? `${spot.caught} of ${spot.shown}`)}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
