import type { TherapyFamilyId } from '@candela/shared';
import s from './Landing.module.css';

const GREEN = '#34D399';
const AMBER = '#FBBF24';
const CYAN = '#22D3EE';
const PINK = '#F472B6';
const SLATE = '#334155';
const INK = '#0B1220';

const PATH = 'M50 300 C 130 60, 250 70, 310 200 S 480 350, 590 110';
const CROWD = ['K', 'M', '3', 'R', 'P', 'W', 'H', 'Q', 'B', 'T', '7', 'N', 'E', '2', 'X', 'Z', 'F', 'A', 'C', 'L', 'U'];
const CODES = ['A9F', 'A7F', 'H7A', 'A7E', 'F7A', 'A7F'];

function Letter({ children, size = 26, fill = INK }: { children: string; size?: number; fill?: string }) {
  return (
    <text textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight={700} fill={fill}>
      {children}
    </text>
  );
}

/** Moving pictures of the activities, drawn in the same style as the how-to-play pages. */
export function ActivityScene({ family }: { family: TherapyFamilyId }) {
  return (
    <svg viewBox="0 0 640 400" className={s.scene} aria-hidden>
      {family === 'spin_field' ? (
        <g transform="translate(320 200)">
          <circle r="150" fill="none" stroke="#1E3A5F" strokeWidth="14" />
          <circle r="40" fill={GREEN} />
          <Letter size={36}>A</Letter>
          <g className={s.spin}>
            {['A', 'K', 'D', 'M', 'R', 'H', 'P', 'T'].map((letter, i) => (
              <g key={letter} transform={`rotate(${i * 45}) translate(0 -150)`}>
                <circle r="29" fill={[GREEN, CYAN, AMBER, PINK][i % 4]} />
                <g transform={`rotate(${-i * 45})`}>
                  <g className={s.unspin}>
                    <Letter>{letter}</Letter>
                  </g>
                </g>
              </g>
            ))}
          </g>
        </g>
      ) : null}

      {family === 'tap_timing' ? (
        <>
          <g className={s.driftA}>
            <circle r="30" fill={SLATE} />
            <Letter fill="#94A3B8">B</Letter>
          </g>
          <g className={s.driftB}>
            <circle r="24" fill={SLATE} />
            <Letter size={20} fill="#94A3B8">
              E
            </Letter>
          </g>
          <g className={s.driftTarget}>
            <circle r="54" fill="none" stroke={GREEN} strokeOpacity="0.35" strokeWidth="2" />
            <circle r="38" fill={GREEN} />
            <Letter size={34}>A</Letter>
          </g>
        </>
      ) : null}

      {family === 'look_jumps'
        ? CROWD.map((ch, i) => {
            const digit = /\d/.test(ch);
            const order = digit ? ['2', '3', '7'].indexOf(ch) : 0;
            return (
              <g key={ch} transform={`translate(${83 + (i % 7) * 79} ${105 + Math.floor(i / 7) * 95})`}>
                {digit ? (
                  <circle r="32" fill={GREEN} className={s.found} style={{ animationDelay: `${order * 1.2}s` }} />
                ) : null}
                <Letter size={32} fill="#CBD5E1">
                  {ch}
                </Letter>
              </g>
            );
          })
        : null}

      {family === 'glimpse_hold' ? (
        <>
          <g transform="translate(320 95)" className={s.flash}>
            <rect x="-92" y="-42" width="184" height="84" rx="16" fill="none" stroke={AMBER} strokeWidth="3" />
            <Letter size={42} fill={AMBER}>
              A7F
            </Letter>
          </g>
          {CODES.map((code, i) => (
            <g key={i} transform={`translate(${150 + (i % 3) * 170} ${225 + Math.floor(i / 3) * 90})`}>
              <rect x="-70" y="-34" width="140" height="68" rx="14" fill="#1E293B" />
              {code === 'A7F' ? <rect x="-70" y="-34" width="140" height="68" rx="14" fill={GREEN} className={s.recall} /> : null}
              <Letter size={28} fill="#E2E8F0">
                {code}
              </Letter>
            </g>
          ))}
        </>
      ) : null}

      {family === 'trace_build' ? (
        <>
          <path d={PATH} fill="none" stroke="#1E293B" strokeWidth="34" strokeLinecap="round" />
          <path d={PATH} pathLength={100} fill="none" stroke={GREEN} strokeWidth="6" strokeLinecap="round" className={s.trace} />
          <g className={s.bee} style={{ offsetPath: `path('${PATH}')` }}>
            <image href="/bee.png" x="-34" y="-34" width="68" height="68" />
          </g>
        </>
      ) : null}
    </svg>
  );
}
