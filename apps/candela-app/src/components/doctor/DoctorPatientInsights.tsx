'use client';

import {
  INSIGHT_DAYS,
  insightDayLabel,
  resolvedTimeZone,
  DAY_PARTS,
  type InsightDays,
  type InsightProgress,
  type InsightVerdict,
  type PatientInsights,
} from '@candela/shared';
import {
  ArrowDownRight,
  CalendarX2,
  Check,
  ChevronDown,
  ChevronRight,
  Gamepad2,
  Plus,
  TrendingDown,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { DownloadReport, SavePicture } from '@/components/shared/SaveButtons';
import { LoadedPart } from '@/components/super-admin/Loaded';
import { patientGamePath, patientPath } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { PracticeCalendar, TimeGrid } from './PracticeGrids';
import { InsightsReport } from './ProgressReports';
import { fileName } from '@/lib/report-pdf';
import { useLoad } from '@/lib/use-load';
import { DotsNote, FOCUS, SessionChart, Sparkline, VERDICTS, VerdictPill, beforeAndNow, percent, plural, seconds } from './ProgressCharts';

const ROWS_SHOWN = 6;
const MUTED = 'text-[13px] leading-[20px] text-[var(--doc-muted)]';
const CARD = `${styles.card} min-w-0 p-4 sm:p-6`;

/** What needs the doctor comes first. */
const VERDICT_ORDER: InsightVerdict[] = ['lower', 'mixed', 'better', 'steady', 'settings', 'few'];
const VERDICT_COLOR: Record<InsightVerdict, string> = {
  lower: '#e0a93a',
  mixed: '#5f7ba6',
  better: '#059669',
  steady: '#8fcbb3',
  settings: '#9db0cc',
  few: '#dcd8cc',
};
const CHECK_ICON: Record<string, LucideIcon> = {
  no_plan: Plus,
  quiet: CalendarX2,
  less: TrendingDown,
  lower: ArrowDownRight,
  skipped: Gamepad2,
};

export function DoctorPatientInsights({ patientId, patientName }: { patientId: string; patientName: string }) {
  const [days, setDays] = useState<InsightDays>(30);
  const path = useMemo(
    () => `/api/doctors/me/patients/${patientId}/insights?days=${days}&timeZone=${encodeURIComponent(resolvedTimeZone())}`,
    [patientId, days],
  );
  const load = useLoad<PatientInsights>(path, { keepPrevious: true });
  const report = load.data;
  return (
    <div className="space-y-4 text-[var(--doc-text)]">
      <h2 className="sr-only">Insights</h2>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="Period" className="flex flex-1 gap-1 rounded-xl border border-[var(--doc-border)] bg-white p-1 sm:flex-none">
          {INSIGHT_DAYS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={days === option}
              onClick={() => setDays(option)}
              className={`min-h-[36px] flex-1 cursor-pointer whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold ${FOCUS} ${
                days === option ? 'bg-[var(--doc-primary)] text-white' : 'text-[var(--doc-text)] hover:bg-[var(--doc-surface-hover)]'
              }`}
            >
              {option} days
            </button>
          ))}
        </div>
        {report ? (
          <>
            <DownloadReport
              iconOnPhone
              name={fileName(patientName, 'insights', `${report.days} days`, report.to)}
              disabled={report.days !== days}
            >
              <InsightsReport data={report} patientName={patientName} />
            </DownloadReport>
            <p className={`${MUTED} max-sm:basis-full sm:order-first sm:mr-auto`}>
              {insightDayLabel(report.startedOn ?? report.from)} to {insightDayLabel(report.to)}
              {report.startedOn ? ', since the Spark joined' : report.comparable ? `, compared with the ${report.days} days before` : ''}
            </p>
          </>
        ) : null}
      </div>
      <LoadedPart<PatientInsights> load={load}>
        {(data) => (
          <div aria-busy={data.days !== days} className={`space-y-4 transition-opacity ${data.days === days ? '' : 'opacity-50'}`}>
            <Checks data={data} patientId={patientId} />
            <Practice data={data} />
            <Progress key={data.days} data={data} patientId={patientId} />
            <Plan data={data} patientId={patientId} />
            {data.truncated ? (
              <p className={MUTED}>This Spark has a very long history. Only the newest sessions are counted here.</p>
            ) : null}
          </div>
        )}
      </LoadedPart>
    </div>
  );
}

/** What the doctor may want to act on. Each point opens the right page. */
function Checks({ data, patientId }: { data: PatientInsights; patientId: string }) {
  if (data.checks.length === 0) {
    return (
      <p className={`${styles.card} flex items-center gap-3 px-4 py-3 text-[14px] font-semibold sm:px-6`}>
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--doc-success-bg)] text-[var(--doc-success-text)]">
          <Check className="size-[18px]" />
        </span>
        Nothing stands out in this period
      </p>
    );
  }
  return (
    <section aria-labelledby="insight-checks" className={`${styles.card} min-w-0 overflow-hidden`}>
      <h3 id="insight-checks" className="px-4 pt-4 text-[16px] font-semibold sm:px-6">
        Worth checking
      </h3>
      <ul className="mt-1 divide-y divide-[var(--doc-border)] px-4 sm:px-6">
        {data.checks.map((check) => {
          const Icon = CHECK_ICON[check.id] ?? ChevronRight;
          return (
            <li key={check.id}>
              <Link
                href={
                  check.gameId
                    ? patientGamePath(patientId, check.gameId, check.levelId ?? null, data.days)
                    : patientPath(patientId, check.view)
                }
                className={`${styles.rowLink} flex items-center gap-3 py-3 text-[14px] leading-5`}
              >
                <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--doc-warning-bg)] text-[var(--doc-warning-text)]">
                  <Icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1 text-pretty">{check.text}</span>
                <ChevronRight aria-hidden className="size-[18px] shrink-0 text-[var(--doc-muted)]" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Large result, then a quieter line: the start of every card below. */
function CardHead({ title, result, note, picture }: { title: string; result: string; note: string; picture?: { name: string; label: string } }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-[13px] font-semibold text-[var(--doc-muted)]">{title}</h3>
        <p className="text-[24px] font-semibold leading-8 tabular-nums max-sm:text-[22px]">{result}</p>
        {note ? <p className={`text-pretty ${MUTED}`}>{note}</p> : null}
      </div>
      {picture ? (
        <span className="flex max-sm:hidden">
          <SavePicture name={picture.name} label={picture.label} />
        </span>
      ) : null}
    </div>
  );
}

function Practice({ data }: { data: PatientInsights }) {
  const { sessions, practisedDays, longestBreak, usualPart } = data;
  const difference = practisedDays.now - practisedDays.before;
  const facts = [
    { label: 'Games finished', value: String(sessions.now) },
    { label: 'On a usual day', value: data.usualMinutes == null ? '—' : `${data.usualMinutes} min` },
    { label: 'Longest break', value: longestBreak ? plural(longestBreak.days, 'day') : sessions.now > 0 ? 'None' : '—' },
  ];
  const times = <TimeGrid data={data} />;
  return (
    <section className={CARD}>
      <CardHead
        title="Practice"
        result={`${data.daysPractised} of ${plural(data.daysCounted, 'day')}`}
        note={
          !data.comparable
            ? ''
            : difference === 0
              ? 'Same as the period before'
              : `${Math.abs(difference)} ${difference > 0 ? 'more' : 'fewer'} than the period before`
        }
        picture={{ name: fileName('practice', data.to), label: 'the practice' }}
      />
      <dl className="mt-3 grid max-w-[480px] grid-cols-3 gap-3">
        {facts.map(({ label, value }) => (
          <div key={label} className="flex min-w-0 flex-col-reverse justify-end">
            <dt className="text-[12px] leading-4 text-[var(--doc-muted)]">{label}</dt>
            <dd className="text-[16px] font-semibold leading-6 tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-x-10 lg:grid-cols-2">
        <div className="min-w-0">
          <PracticeCalendar data={data} />
        </div>
        <div className="min-w-0 max-lg:hidden">{times}</div>
      </div>
      {sessions.now > 0 ? (
        <details className="group/times mt-4 border-t border-[var(--doc-border)] lg:hidden">
          <summary className={`-mb-2 flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-semibold ${FOCUS}`}>
            <span>
              When they practise
              {usualPart != null ? (
                <span className="block text-[13px] font-normal leading-4 text-[var(--doc-muted)]">
                  Mostly {usualPart === 3 ? 'at night' : `in the ${DAY_PARTS[usualPart].split(' (')[0].toLowerCase()}`}
                </span>
              ) : null}
            </span>
            <ChevronDown aria-hidden className="size-[18px] shrink-0 text-[var(--doc-muted)] transition-transform group-open/times:rotate-180" />
          </summary>
          {times}
        </details>
      ) : null}
    </section>
  );
}

function Progress({ data, patientId }: { data: PatientInsights; patientId: string }) {
  const [all, setAll] = useState(false);
  const { progress } = data;
  if (progress.length === 0) {
    return (
      <section className={CARD}>
        <h3 className="text-[13px] font-semibold text-[var(--doc-muted)]">Progress</h3>
        <p className="mt-1 text-[14px]">No game with an accuracy was played in this period.</p>
      </section>
    );
  }
  const counts = VERDICT_ORDER.map((verdict) => ({ verdict, count: progress.filter((row) => row.verdict === verdict).length })).filter(
    ({ count }) => count > 0,
  );
  const count = (verdict: InsightVerdict) => counts.find((item) => item.verdict === verdict)?.count ?? 0;
  const sorted = VERDICT_ORDER.flatMap((verdict) => progress.filter((row) => row.verdict === verdict));
  const early = count('few');
  // Results that say something come first. The others wait behind the button.
  const first = Math.min(ROWS_SHOWN, sorted.length - early || sorted.length);
  const rows = all ? sorted : sorted.slice(0, first);
  const more = sorted.length - first;
  const clear = (['better', 'lower', 'mixed'] as const).filter((verdict) => count(verdict) > 0);
  const result =
    clear.length > 0
      ? clear.map((verdict) => `${count(verdict)} ${verdict}`).join(', ')
      : count('steady') > 0
        ? 'No clear change'
        : count('settings') > 0
          ? 'Settings changed'
          : 'Too early to say';
  return (
    <section className={CARD}>
      <CardHead
        title="Progress"
        result={result}
        note="Average before → now, for each game and level"
      />
      <div aria-hidden className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {counts.map(({ verdict, count: size }) => (
          <span key={verdict} style={{ flexGrow: size, background: VERDICT_COLOR[verdict] }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--doc-muted)]">
        {counts.map(({ verdict, count: size }) => (
          <li key={verdict} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: VERDICT_COLOR[verdict] }} />
            {size} {VERDICTS[verdict].label.toLowerCase()}
          </li>
        ))}
      </ul>
      <ul className="mt-3 divide-y divide-[var(--doc-border)] border-t border-[var(--doc-border)]">
        {rows.map((row) => (
          <ProgressRow key={`${row.gameId}|${row.levelId}`} row={row} data={data} patientId={patientId} />
        ))}
      </ul>
      {more > 0 ? (
        <button type="button" onClick={() => setAll(!all)} className={`${styles.secondaryBtn} mt-3 min-h-[40px]`}>
          {all ? 'Show fewer' : more === early ? `Show ${more} with too few sessions` : `Show ${more} more`}
        </button>
      ) : null}
      {data.scoringNote ? <p className={`mt-3 ${MUTED}`}>{data.scoringNote}</p> : null}
    </section>
  );
}

function Plan({ data, patientId }: { data: PatientInsights; patientId: string }) {
  const { plan, daysCounted } = data;
  const played = plan.filter((game) => game.daysPlayed > 0).length;
  return (
    <section className={CARD}>
      <CardHead
        title="Plan"
        result={plan.length === 0 ? 'No games yet' : `${played} of ${plural(plan.length, 'game')} played`}
        note={plan.length === 0 ? '' : 'Days each game was played'}
        picture={plan.length === 0 ? undefined : { name: fileName('games in the plan', data.to), label: 'the games in the plan' }}
      />
      {plan.length > 0 ? (
        <ul className="mt-3 grid gap-x-10 gap-y-3 lg:grid-cols-2">
          {plan.map((game) => (
            <li key={game.gameId}>
              <div className="flex items-baseline justify-between gap-3 text-[14px] leading-5">
                <span className="min-w-0 truncate font-semibold">{game.gameName}</span>
                {game.daysPlayed > 0 ? (
                  <span className="shrink-0 text-[13px] tabular-nums text-[var(--doc-muted)]">{plural(game.daysPlayed, 'day')}</span>
                ) : (
                  <span className="shrink-0 text-[13px] font-medium text-[var(--doc-warning-text)]">
                    {game.lastPlayed ? `Last played ${insightDayLabel(game.lastPlayed)}` : 'Never played'}
                  </span>
                )}
              </div>
              <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--doc-surface-hover)]">
                <div
                  className="h-full rounded-full bg-[var(--doc-primary)]"
                  style={{ width: `${Math.min(100, (game.daysPlayed / Math.max(1, daysCounted)) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {data.notInPlan.length > 0 ? <p className={`mt-3 ${MUTED}`}>Also played, not in the plan now: {data.notInPlan.join(', ')}</p> : null}
      <Link
        data-no-picture
        href={patientPath(patientId, 'prescription')}
        className={`mt-2 -mb-2 inline-flex min-h-[40px] items-center gap-0.5 text-[13px] font-semibold text-[var(--doc-primary)] hover:underline ${FOCUS}`}
      >
        Open the plan
        <ChevronRight aria-hidden className="size-4" />
      </Link>
    </section>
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
          <span className="line-clamp-2 text-[12px] leading-4 text-[var(--doc-muted)]">
            {row.levelName} · <span className="whitespace-nowrap">{plural(row.now.sessions, 'session')}</span>
            {row.inPlan ? '' : ' · not in the plan'}
          </span>
        </span>
        <span className="hidden md:block">
          <Sparkline progress={row} />
        </span>
        {/* On phones both numbers share a line: the % and the s say what they are. */}
        <span className="order-1 col-span-3 tabular-nums max-md:flex max-md:gap-5 max-md:text-[14px] md:order-none md:col-span-1">
          <span className="font-semibold">{beforeAndNow(percent(row.before.accuracy), percent(row.now.accuracy))}</span>
          <span className="text-[12px] text-[var(--doc-muted)] max-md:hidden md:block">{row.accuracyLabel}</span>
          {hasTime ? (
            <span className="font-semibold md:hidden">{beforeAndNow(seconds(row.before.timeSec), seconds(row.now.timeSec))}</span>
          ) : null}
        </span>
        <span className="tabular-nums max-md:hidden">
          {hasTime ? (
            <>
              <span className="font-semibold">{beforeAndNow(seconds(row.before.timeSec), seconds(row.now.timeSec))}</span>
              <span className="block text-[12px] text-[var(--doc-muted)]">{row.timeLabel}</span>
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
        headline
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
        headline
      />
      <p className="mt-3 text-pretty text-[12px] leading-[18px] text-[var(--doc-muted)]">
        <DotsNote />
        {row.points.some((point) => point.earlier) ? ' Hollow dots use the earlier scoring and are not in the averages.' : ''}
      </p>
      <Link
        href={patientGamePath(patientId, row.gameId, row.levelId, data.days)}
        className={`mt-1 inline-flex min-h-[40px] items-center gap-0.5 text-[13px] font-semibold text-[var(--doc-primary)] hover:underline ${FOCUS}`}
      >
        See each session in Analytics
        <ChevronRight aria-hidden className="size-4" />
      </Link>
    </div>
  );
}
