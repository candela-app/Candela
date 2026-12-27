'use client';

import {
  INSIGHT_DAYS,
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
import { createPortal } from 'react-dom';
import { DownloadReport, SavePicture } from '@/components/shared/SaveButtons';
import { BarChart, NAVY } from '@/components/super-admin/Charts';
import { InsightCard } from '@/components/super-admin/InsightCards';
import { Loaded } from '@/components/super-admin/Loaded';
import { StatCard } from '@/components/super-admin/StatCard';
import { patientGamePath, patientPath } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { NOTE, PracticeCalendar, TimeGrid } from './PracticeGrids';
import { InsightsReport } from './ProgressReports';
import { fileName } from '@/lib/report-pdf';
import { ColourKey, DotsNote, FOCUS, SessionChart, Sparkline, VERDICTS, VerdictPill, beforeAndNow, percent, plural, seconds } from './ProgressCharts';

const ROWS_SHOWN = 6;

export function DoctorPatientInsights({ patientId, patientName }: { patientId: string; patientName: string }) {
  const [days, setDays] = useState<InsightDays>(30);
  /** The place beside the period where the report button goes once there is something to report. */
  const [corner, setCorner] = useState<HTMLElement | null>(null);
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
        <div className="flex flex-wrap items-center gap-3">
          <div ref={setCorner} className="order-1 empty:hidden" />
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
      </div>
      <Loaded<PatientInsights> path={path}>
        {(data) => (
          <div aria-busy={data.days !== days} className={`space-y-5 transition-opacity ${data.days === days ? '' : 'opacity-50'}`}>
            <Insights key={data.days} data={data} patientId={patientId} patientName={patientName} corner={corner} />
          </div>
        )}
      </Loaded>
    </div>
  );
}

function Insights({
  data,
  patientId,
  patientName,
  corner,
}: {
  data: PatientInsights;
  patientId: string;
  patientName: string;
  corner: HTMLElement | null;
}) {
  const { sessions, practisedDays, longestBreak } = data;
  const compared = (now: number, before: number) => {
    if (!data.comparable) return 'Nothing to compare with yet';
    if (now === before) return `Same as the ${data.days} days before`;
    return `${Math.abs(now - before)} ${now > before ? 'more' : 'fewer'} than the ${data.days} days before`;
  };
  return (
    <>
      {corner
        ? createPortal(
            <DownloadReport name={fileName(patientName, 'insights', `${data.days} days`, data.to)}>
              <InsightsReport data={data} patientName={patientName} />
            </DownloadReport>,
            corner,
          )
        : null}
      <section className={`${styles.card} p-4 sm:p-6`}>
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
        <InsightCard
          title="Practice calendar"
          description="Darker means more games finished that day"
          action={<SavePicture name={fileName('practice calendar', data.to)} label="the practice calendar" />}
        >
          <PracticeCalendar data={data} />
        </InsightCard>
        <InsightCard
          title="When they practise"
          description="Games finished, by your local time"
          action={<SavePicture name={fileName('practice times', data.to)} label="the practice times" />}
        >
          <TimeGrid data={data} />
        </InsightCard>
      </div>

      <InsightCard title="Progress in each game" description="Average of the period before, then of this period. Open a game to see each session.">
        <ColourKey className="mb-2 md:justify-end" />
        <ProgressList data={data} patientId={patientId} />
      </InsightCard>

      <InsightCard
        title="Games in the plan"
        description={`Days each game was played, of ${plural(data.daysCounted, 'day')}`}
        action={<SavePicture name={fileName('games in the plan', data.to)} label="the games in the plan" />}
      >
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
    <div className="mb-4 rounded-xl border border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] p-4 max-sm:border-0 max-sm:bg-transparent max-sm:p-0 sm:p-5">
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
        picture={`${row.gameName}, ${row.levelName}`}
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
        picture={`${row.gameName}, ${row.levelName}`}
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
        <DotsNote />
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
