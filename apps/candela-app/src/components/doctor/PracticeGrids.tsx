import { DAY_PARTS, INSIGHT_MIN_SESSIONS, insightDayLabel, type PatientInsights } from '@candela/shared';
import { GOLD, Tip } from '@/components/super-admin/Charts';
import { FOCUS, plural } from './ProgressCharts';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const NOTE = 'mt-4 border-t border-[var(--doc-border)] pt-3 text-pretty text-[12px] leading-[18px] text-[var(--doc-muted)]';

/** One colour from light to dark. The number is always written in the square as well. */
const SHADES = [
  { background: 'var(--doc-surface-subtle)', color: 'var(--doc-muted)' },
  { background: '#c9d3e3', color: 'var(--doc-text)' },
  { background: '#56719c', color: '#ffffff' },
  { background: '#2c3e5c', color: '#ffffff' },
];
const calendarShade = (sessions: number) => (sessions === 0 ? 0 : sessions <= 2 ? 1 : sessions <= 4 ? 2 : 3);

export function PracticeCalendar({ data }: { data: PatientInsights }) {
  const { calendar } = data;
  const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const first = weekday(calendar[0].day);
  // One week is a single row that starts on its own first day.
  const oneWeek = calendar.length <= 7;
  const headings = WEEKDAYS.map((_, index) => WEEKDAYS[(index + (oneWeek ? first : 0)) % 7]);
  const changes = new Set(data.planChanges);
  return (
    <>
      <div className="mt-4 grid grid-cols-7 gap-1 text-[12px] tabular-nums">
        {headings.map((name) => (
          <span key={name} aria-hidden className="pb-1 text-center text-[11px] text-[var(--doc-muted)]">
            {name.slice(0, 3)}
          </span>
        ))}
        {oneWeek ? null : Array.from({ length: first }, (_, index) => <span key={index} />)}
        {calendar.map((day, index) => {
          const beforeStart = data.startedOn != null && day.day < data.startedOn;
          const changed = changes.has(day.day);
          const lines = [
            beforeStart ? 'Before the Spark joined' : day.sessions === 0 ? 'No practice' : `${plural(day.sessions, 'game')} finished`,
            ...(day.sessions > 0 ? [`About ${Math.max(1, Math.round(day.durationSec / 60))} min`] : []),
            ...(changed ? ['Plan changed'] : []),
          ];
          const column = oneWeek ? index : (first + index) % 7;
          const title = `${headings[column]}, ${insightDayLabel(day.day)}`;
          return (
            <div
              key={day.day}
              tabIndex={0}
              role="img"
              aria-label={`${title}: ${lines.join(', ')}`}
              className={`group relative flex items-center justify-center rounded-md ${calendar.length > 31 ? 'h-6' : 'h-10'} ${FOCUS}`}
              style={beforeStart ? { color: 'var(--doc-border-strong)' } : SHADES[calendarShade(day.sessions)]}
            >
              {Number(day.day.slice(8))}
              {changed ? <PlanMark className="absolute right-0.5 top-0.5" /> : null}
              <Tip title={title} lines={lines} className={`bottom-full ${column < 4 ? 'left-0' : 'right-0'}`} />
            </div>
          );
        })}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--doc-muted)]">
        {['None', '1 or 2', '3 or 4', '5 or more'].map((label, index) => (
          <li key={label} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-3 rounded-[3px] border border-[var(--doc-border)]"
              style={{ background: SHADES[index].background }}
            />
            {label}
          </li>
        ))}
        {data.planChanges.length > 0 ? (
          <li className="flex items-center gap-1.5">
            <PlanMark /> Plan changed
          </li>
        ) : null}
      </ul>
    </>
  );
}

const PlanMark = ({ className = '' }: { className?: string }) => (
  <span aria-hidden className={`size-2.5 rounded-full ring-2 ring-white ${className}`} style={{ background: GOLD }} />
);

export function TimeGrid({ data }: { data: PatientInsights }) {
  const { times, usualPart, sessions } = data;
  const devices = data.devices.some((device) => device.label !== 'Not recorded') ? data.devices : [];
  const max = Math.max(...times.flat());
  if (max === 0) return <p className="py-8 text-center text-[13px] text-[var(--doc-muted)]">No practice in this period.</p>;
  const shade = (value: number) => (value === 0 ? 0 : Math.ceil((value / max) * 3));
  return (
    <>
      <table className="mt-4 w-full table-fixed border-separate border-spacing-1 text-[12px] tabular-nums">
        <thead>
          <tr className="text-[11px] text-[var(--doc-muted)]">
            <td className="w-[76px]" />
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col" className="pb-1 font-normal">
                <abbr title={name} className="no-underline">
                  {name.slice(0, 3)}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DAY_PARTS.map((label, part) => {
            const [name, hours] = label.replace(')', '').split(' (');
            return (
              <tr key={label}>
                <th scope="row" className="pr-1 text-left font-medium leading-[15px]">
                  {name}
                  <span className="block text-[11px] font-normal text-[var(--doc-muted)]">{hours}</span>
                </th>
                {WEEKDAYS.map((weekday, index) => (
                  <td
                    key={weekday}
                    title={`${weekday}, ${name.toLowerCase()}: ${plural(times[index][part], 'game')}`}
                    className="h-10 rounded-md text-center"
                    style={SHADES[shade(times[index][part])]}
                  >
                    {times[index][part]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className={NOTE}>
        {usualPart != null
          ? `Usually ${usualPart === 3 ? 'at night' : `in the ${DAY_PARTS[usualPart].split(' (')[0].toLowerCase()}`}: ${times.reduce((sum, day) => sum + day[usualPart], 0)} of ${sessions.now} games.`
          : sessions.now < INSIGHT_MIN_SESSIONS
            ? 'Too few games to see a usual time.'
            : 'No usual time: less than half of the games fall in any one part of the day.'}
        {devices.length > 0 ? ` Played on: ${devices.map((device) => `${device.label} (${device.sessions})`).join(', ')}.` : ''}
      </p>
    </>
  );
}
