'use client';

import {
  DAY_PARTS,
  INSIGHT_DAYS,
  INSIGHT_MIN_SESSIONS,
  insightDayLabel,
  resolvedTimeZone,
  type InsightDays,
  type InsightProgress,
  type PatientInsights,
} from '@candela/shared';
import {
  CalendarDays,
  ChevronDown,
  Clock,
  PauseCircle,
  Activity,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BarChart, GOLD, NAVY, Tip } from '@/components/super-admin/Charts';
import { InsightCard } from '@/components/super-admin/InsightCards';
import { Loaded } from '@/components/super-admin/Loaded';
import { StatCard } from '@/components/super-admin/StatCard';
import { patientGamePath, patientPath } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { ColourKey, FOCUS, SessionChart, Sparkline, VERDICTS, VerdictPill, beforeAndNow, percent, plural, seconds } from './ProgressCharts';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ROWS_SHOWN = 6;
const NOTE = 'mt-4 border-t border-[var(--doc-border)] pt-3 text-pretty text-[12px] leading-[18px] text-[var(--doc-muted)]';

/** One colour from light to dark. The number is always written in the square as well. */
const SHADES = [
  { background: 'var(--doc-surface-subtle)', color: 'var(--doc-muted)' },
  { background: '#c9d3e3', color: 'var(--doc-text)' },
  { background: '#56719c', color: '#ffffff' },
  { background: '#2c3e5c', color: '#ffffff' },
];
const calendarShade = (sessions: number) => (sessions === 0 ? 0 : sessions <= 2 ? 1 : sessions <= 4 ? 2 : 3);

export function DoctorPatientInsights({ patientId }: { patientId: string }) {
  const [days, setDays] = useState<InsightDays>(30);
  const path = useMemo(
    () => `/api/doctors/me/patients/${patientId}/insights?days=${days}&timeZone=${encodeURIComponent(resolvedTimeZone())}`,
    [patientId, days],
  );
  return (
    <div className="space-y-5 text-[var(--doc-text)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold">Insights</h2>
          <p className="text-[13px] text-[var(--doc-muted)]">Finished games only, compared with the same number of days before.</p>
        </div>
        <div role="group" aria-label="Period" className="flex gap-1 rounded-xl border border-[var(--doc-border)] bg-white p-1">
          {INSIGHT_DAYS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={days === option}
              onClick={() => setDays(option)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-semibold ${FOCUS} ${
                days === option ? 'bg-[var(--doc-primary)] text-white' : 'text-[var(--doc-text)] hover:bg-[var(--doc-surface-hover)]'
              }`}
            >
              {option} days
            </button>
          ))}
        </div>
      </div>
      <Loaded<PatientInsights> path={path}>
        {(data) => (
          <div aria-busy={data.days !== days} className={`space-y-5 transition-opacity ${data.days === days ? '' : 'opacity-50'}`}>
            <Insights key={data.days} data={data} patientId={patientId} />
          </div>
        )}
      </Loaded>
    </div>
  );
}

function Insights({ data, patientId }: { data: PatientInsights; patientId: string }) {
  const { sessions, practisedDays, longestBreak } = data;
  const compared = (now: number, before: number) => {
    if (!data.comparable) return 'Nothing to compare with yet';
    if (now === before) return `Same as the ${data.days} days before`;
    return `${Math.abs(now - before)} ${now > before ? 'more' : 'fewer'} than the ${data.days} days before`;
  };
  return (
    <>
      <section className={`${styles.card} p-5 sm:p-6`}>
        <div className={`grid gap-x-10 gap-y-5 ${data.checks.length > 0 ? 'lg:grid-cols-2' : ''}`}>
          <div>
            <h3 className="text-[16px] font-semibold">In short</h3>
            <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">
              {insightDayLabel(data.startedOn ?? data.from)} to {insightDayLabel(data.to)}
              {data.startedOn ? ', since the Spark joined' : ''}
            </p>
            <ul className="mt-3 space-y-1.5 text-pretty text-[14px] leading-[22px]">
              {data.summary.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          {data.checks.length > 0 ? (
            <div>
              <h3 className="text-[16px] font-semibold">Worth checking</h3>
              <ul className="mt-3 space-y-2">
                {data.checks.map((check) => (
                  <li key={check.id}>
                    <Link
                      href={
                        check.gameId
                          ? patientGamePath(patientId, check.gameId, check.levelId ?? null, data.days)
                          : patientPath(patientId, check.view)
                      }
                      className={`block text-pretty rounded-r-lg border-l-[3px] border-[var(--doc-highlight)] bg-[var(--doc-surface-subtle)] px-3 py-2.5 text-[13px] leading-[20px] hover:bg-[var(--doc-surface-hover)] ${FOCUS}`}
                    >
                      {check.text}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>

      <div className={styles.overviewMetricsGrid}>
        <StatCard
          label="Days practised"
          value={`${data.daysPractised} of ${data.daysCounted}`}
          note={compared(practisedDays.now, practisedDays.before)}
          icon={CalendarDays}
        />
        <StatCard label="Games finished" value={sessions.now} note={compared(sessions.now, sessions.before)} icon={Activity} />
        <StatCard
          label="Usual practice"
          value={data.usualMinutes == null ? '—' : `${data.usualMinutes} min`}
          note={data.usualMinutes == null ? 'No practice in this period' : 'On a day with practice'}
          icon={Clock}
        />
        <StatCard
          label="Longest break"
          value={longestBreak ? plural(longestBreak.days, 'day') : sessions.now > 0 ? 'None' : '—'}
          note={
            longestBreak
              ? longestBreak.days === 1
                ? insightDayLabel(longestBreak.from)
                : `${insightDayLabel(longestBreak.from)} to ${insightDayLabel(longestBreak.to)}`
              : sessions.now > 0
                ? 'Practised every day'
                : 'No practice in this period'
          }
          icon={PauseCircle}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <InsightCard title="Practice calendar" description="Darker means more games finished that day">
          <PracticeCalendar data={data} />
        </InsightCard>
        <InsightCard title="When they practise" description="Games finished, by your local time">
          <TimeGrid data={data} />
        </InsightCard>
      </div>

      <InsightCard title="Progress in each game" description="Average of the period before, then of this period. Open a game to see each session.">
        <ColourKey className="mb-2 md:justify-end" />
        <ProgressList data={data} patientId={patientId} />
      </InsightCard>

      <InsightCard title="Games in the plan" description={`Days each game was played, of ${plural(data.daysCounted, 'day')}`}>
        <BarChart
          series={[{ label: 'Days played', color: NAVY }]}
          rows={data.plan.map((game) => ({
            id: game.gameId,
            label: game.gameName,
            values: [game.daysPlayed],
            note: game.lastPlayed ? `Last played ${insightDayLabel(game.lastPlayed)}` : 'Never played',
          }))}
          empty={
            data.plan.length === 0
              ? 'No games in the plan yet.'
              : `None played in this period: ${data.plan.map((game) => game.gameName).join(', ')}.`
          }
        />
        {data.notInPlan.length > 0 ? <p className={NOTE}>Played, but not in the plan now: {data.notInPlan.join(', ')}</p> : null}
      </InsightCard>

      {data.truncated ? (
        <p className="text-[12px] text-[var(--doc-muted)]">This Spark has a very long history. Only the newest sessions are counted here.</p>
      ) : null}
    </>
  );
}

function PracticeCalendar({ data }: { data: PatientInsights }) {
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

function TimeGrid({ data }: { data: PatientInsights }) {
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

function ProgressList({ data, patientId }: { data: PatientInsights; patientId: string }) {
  const [all, setAll] = useState(false);
  const rows = all ? data.progress : data.progress.slice(0, ROWS_SHOWN);
  if (rows.length === 0) {
    return <p className="py-8 text-center text-[13px] text-[var(--doc-muted)]">No game with an accuracy was played in this period.</p>;
  }
  return (
    <>
      <ul className="mt-3 divide-y divide-[var(--doc-border)]">
        {rows.map((row) => (
          <ProgressRow key={`${row.gameId}|${row.levelId}`} row={row} data={data} patientId={patientId} />
        ))}
      </ul>
      {data.progress.length > ROWS_SHOWN ? (
        <button type="button" onClick={() => setAll(!all)} className={`${styles.secondaryBtn} mt-3`}>
          {all ? 'Show fewer' : `Show all ${data.progress.length}`}
        </button>
      ) : null}
      {data.scoringNote ? <p className={NOTE}>{data.scoringNote}</p> : null}
    </>
  );
}

function ProgressRow({ row, data, patientId }: { row: InsightProgress; data: PatientInsights; patientId: string }) {
  const [open, setOpen] = useState(false);
  const hasTime = row.now.timeSec != null;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto_18px] items-center gap-x-4 gap-y-1.5 rounded-md py-3 text-left text-[13px] hover:bg-[var(--doc-surface-subtle)] md:grid-cols-[minmax(0,1.6fr)_110px_minmax(0,1.1fr)_minmax(0,1.1fr)_150px_18px] ${FOCUS}`}
      >
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold">{row.gameName}</span>
          <span className="block truncate text-[12px] text-[var(--doc-muted)]">
            {row.levelName} · {plural(row.now.sessions, 'session')}
            {row.inPlan ? '' : ' · not in the plan'}
          </span>
        </span>
        <span className="hidden md:block">
          <Sparkline progress={row} />
        </span>
        <span className="order-1 col-span-3 tabular-nums md:order-none md:col-span-1">
          <span className="font-semibold">{beforeAndNow(percent(row.before.accuracy), percent(row.now.accuracy))}</span>
          <span className="ml-1.5 text-[12px] text-[var(--doc-muted)] md:ml-0 md:block">{row.accuracyLabel}</span>
        </span>
        <span className={`order-1 col-span-3 tabular-nums md:order-none md:col-span-1 ${hasTime ? '' : 'hidden md:block'}`}>
          {hasTime ? (
            <>
              <span className="font-semibold">{beforeAndNow(seconds(row.before.timeSec), seconds(row.now.timeSec))}</span>
              <span className="ml-1.5 text-[12px] text-[var(--doc-muted)] md:ml-0 md:block">{row.timeLabel}</span>
            </>
          ) : null}
        </span>
        <VerdictPill verdict={row.verdict} />
        <ChevronDown aria-hidden className={`size-[18px] text-[var(--doc-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? <ProgressDetail row={row} data={data} patientId={patientId} help={VERDICTS[row.verdict].help} /> : null}
    </li>
  );
}

function ProgressDetail({
  row,
  data,
  patientId,
  help,
}: {
  row: InsightProgress;
  data: PatientInsights;
  patientId: string;
  help: string;
}) {
  const hasTime = row.points.some((point) => point.timeSec != null);
  return (
    <div className="mb-4 rounded-xl border border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] p-4 sm:p-5">
      <p className="text-pretty text-[13px] leading-[20px]">{help}</p>
      {row.changedSettings.length > 0 ? (
        <ul className="mt-1 text-[13px] leading-[20px]">
          {row.changedSettings.map((change) => (
            <li key={change.label}>
              {change.label}: mostly {change.before} before, mostly {change.now} now
            </li>
          ))}
        </ul>
      ) : null}
      <SessionChart
        title={row.accuracyLabel}
        points={row.points.map((point) => ({ ...point, value: point.accuracy }))}
        period={data}
        format={percent}
        unit="%"
        full
        verdict={row.verdict}
        before={row.before.accuracy}
        now={row.now.accuracy}
        better="higher"
      />
      <SessionChart
        title={row.timeLabel}
        points={row.points.map((point) => ({ ...point, value: point.timeSec }))}
        period={data}
        format={seconds}
        unit="s"
        verdict={row.verdict}
        before={row.before.timeSec}
        now={row.now.timeSec}
        better="lower"
      />
      <p className="mt-3 text-pretty text-[12px] leading-[18px] text-[var(--doc-muted)]">
        Pale dots are single sessions. The line joins the average of each day with practice.
        {row.points.some((point) => point.earlier) ? ' Hollow dots use the earlier scoring and are not in the averages.' : ''}
      </p>
      <details className="mt-3 text-[13px]">
        <summary className={`w-fit cursor-pointer font-semibold text-[var(--doc-primary)] ${FOCUS}`}>Show as a table</summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-[var(--doc-border)] bg-white">
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-white text-[12px] text-[var(--doc-muted)]">
              <tr>
                <th className="px-3 py-2 font-medium">Session</th>
                <th className="px-3 py-2 font-medium">{row.accuracyLabel}</th>
                {hasTime ? <th className="px-3 py-2 font-medium">{row.timeLabel}</th> : null}
              </tr>
            </thead>
            <tbody>
              {[...row.points].reverse().map((point, index) => (
                <tr key={`${point.at}|${index}`} className="border-t border-[var(--doc-border)]">
                  <td className="px-3 py-1.5">
                    {insightDayLabel(point.day)}, {new Date(point.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                    {point.earlier ? ' (earlier scoring)' : ''}
                  </td>
                  <td className="px-3 py-1.5">{percent(point.accuracy)}</td>
                  {hasTime ? <td className="px-3 py-1.5">{seconds(point.timeSec)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <Link
        href={patientGamePath(patientId, row.gameId, row.levelId, data.days)}
        className="mt-3 inline-block text-[13px] font-semibold text-[var(--doc-primary)] hover:underline"
      >
        Open this game in Analytics
      </Link>
    </div>
  );
}
