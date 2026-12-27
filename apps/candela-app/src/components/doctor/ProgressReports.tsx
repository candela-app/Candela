import { insightDayLabel, type GameAnalytics, type GameLevel, type InsightProgress, type PatientInsights } from '@candela/shared';
import logoPng from '@candela/shared/assets/updated_Web logo.png';
import type { ReactNode } from 'react';
import { BarChart, NAVY } from '@/components/super-admin/Charts';
import { useAuth } from '@/lib/auth-context';
import { PracticeCalendar, TimeGrid } from './PracticeGrids';
import {
  DotsNote,
  MARKS_SHOWN,
  SessionChart,
  VERDICTS,
  VerdictPill,
  beforeAndNow,
  measureFormat,
  percent,
  plural,
  seconds,
  settingMarks,
} from './ProgressCharts';

/*
 * What `DownloadReport` saves. Every part is kept in one piece on a page. The width is always the same,
 * so nothing here may depend on the size of the screen.
 */

const logoSrc = typeof logoPng === 'string' ? logoPng : (logoPng as { src: string }).src;
const MUTED = 'text-[13px] leading-[20px] text-[var(--doc-muted)]';

function Part({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div data-report-part="" className={`flow-root bg-white px-1 py-1 ${className}`}>
      {children}
    </div>
  );
}

const PartTitle = ({ children }: { children: ReactNode }) => <h2 className="text-[17px] font-semibold">{children}</h2>;

const fullDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function Heading({ title, patientName, from, to }: { title: string; patientName: string; from: string; to: string }) {
  const { session } = useAuth();
  const lines = [
    ['Name', patientName],
    ['Period', `${fullDay(from)} to ${fullDay(to)}`],
    ['Prepared by', session?.user.name ?? ''],
    ['Prepared on', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })],
  ];
  return (
    <Part>
      <div className="flex items-center justify-between border-b-2 border-[var(--doc-text)] pb-3">
        <h1 className="text-[24px] font-semibold">{title}</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} alt="Kandela" className="h-[34px] w-auto" />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-[13px] leading-[20px]">
        {lines.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-[82px] shrink-0 text-[var(--doc-muted)]">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </Part>
  );
}

function Notes({ notes }: { notes: Array<string | null> }) {
  return (
    <Part className="border-t border-[var(--doc-border)]">
      <div className={`mt-2 space-y-1 ${MUTED}`}>
        <p>
          <DotsNote report /> The darker part on the left of each graph is the period before.
        </p>
        {notes.map((note) => (note ? <p key={note}>{note}</p> : null))}
        <p>These are game results from practice at home. They are not a medical test, and practice does not replace therapy.</p>
      </div>
    </Part>
  );
}

/** `saveReport` continues a long table on the next page, between two rows and with its headings again. */
function Table({ title, headings, widths, rows }: { title: string; headings: string[]; widths: string[]; rows: ReactNode[][] }) {
  if (rows.length === 0) return null;
  return (
    <Part>
      <PartTitle>{title}</PartTitle>
      <table className="mt-2 w-full table-fixed text-left text-[13px] tabular-nums">
        <colgroup>
          {widths.map((width, column) => (
            <col key={column} style={{ width }} />
          ))}
        </colgroup>
        <thead className="text-[12px] text-[var(--doc-muted)]">
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col" className="py-1.5 pr-3 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, row) => (
            <tr key={row} className="border-t border-[var(--doc-border)] align-top">
              {cells.map((cell, column) => (
                <td key={column} className="py-2 pr-3">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Part>
  );
}

const nameAndLevel = (row: InsightProgress) => (
  <>
    <span className="block font-semibold">{row.gameName}</span>
    <span className="block text-[12px] text-[var(--doc-muted)]">{row.levelName}</span>
  </>
);

export function InsightsReport({ data, patientName }: { data: PatientInsights; patientName: string }) {
  const { longestBreak } = data;
  return (
    <>
      <Heading title="Practice insights" patientName={patientName} from={data.startedOn ?? data.from} to={data.to} />
      <Part>
        <PartTitle>In short</PartTitle>
        <ul className="mt-2 space-y-1 text-[14px] leading-[22px]">
          {data.summary.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <dl className="mt-4 grid grid-cols-4 gap-4">
          {[
            ['Days practised', `${data.daysPractised} of ${data.daysCounted}`],
            ['Games finished', String(data.sessions.now)],
            ['Usual practice', data.usualMinutes == null ? '—' : `${data.usualMinutes} min a day`],
            ['Longest break', longestBreak ? plural(longestBreak.days, 'day') : data.sessions.now > 0 ? 'None' : '—'],
          ].map(([label, value]) => (
            <div key={label} className="border-l-2 border-[var(--doc-border-strong)] pl-3">
              <dt className="text-[12px] text-[var(--doc-muted)]">{label}</dt>
              <dd className="mt-0.5 text-[18px] font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Part>
      {data.checks.length > 0 ? (
        <Part>
          <PartTitle>Worth checking</PartTitle>
          <ul className="mt-2 space-y-1.5 text-[13px] leading-[20px]">
            {data.checks.map((check) => (
              <li key={check.id} className="border-l-[3px] border-[var(--doc-highlight)] pl-3">
                {check.text}
              </li>
            ))}
          </ul>
        </Part>
      ) : null}
      <Part>
        <div className="grid grid-cols-2 gap-8">
          <div>
            <PartTitle>Practice calendar</PartTitle>
            <PracticeCalendar data={data} />
          </div>
          <div>
            <PartTitle>When they practise</PartTitle>
            <TimeGrid data={data} />
          </div>
        </div>
      </Part>
      <Table
        title="Progress in each game"
        widths={['34%', '12%', '16%', '16%', '22%']}
        headings={['Game', 'Sessions', 'Accuracy', 'Time', 'Compared with before']}
        rows={data.progress.map((row) => [
          nameAndLevel(row),
          row.now.sessions,
          beforeAndNow(percent(row.before.accuracy), percent(row.now.accuracy)),
          beforeAndNow(seconds(row.before.timeSec), seconds(row.now.timeSec)),
          <VerdictPill key="verdict" verdict={row.verdict} />,
        ])}
      />
      {data.plan.length > 0 ? (
        <Part>
          <PartTitle>Games in the plan</PartTitle>
          <p className={MUTED}>Days each game was played, of {plural(data.daysCounted, 'day')}</p>
          <BarChart
            series={[{ label: 'Days played', color: NAVY }]}
            rows={data.plan.map((game) => ({ id: game.gameId, label: game.gameName, values: [game.daysPlayed] }))}
            empty="None played in this period."
          />
        </Part>
      ) : null}
      <Notes
        notes={[data.scoringNote, data.truncated ? 'This is a very long history. Only the newest sessions are counted here.' : null]}
      />
      {data.progress.map((row) => (
        <Part key={`${row.gameId}|${row.levelId}`}>
          <div className="flex items-center gap-3 border-t border-[var(--doc-border)] pt-4">
            <PartTitle>
              {row.gameName}, {row.levelName}
            </PartTitle>
            <VerdictPill verdict={row.verdict} />
          </div>
          <SessionChart
            report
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
            report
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
        </Part>
      ))}
    </>
  );
}

export function GameReport({ data, levels, patientName }: { data: GameAnalytics; levels: GameLevel[]; patientName: string }) {
  return (
    <>
      <Heading title={`${data.gameName} report`} patientName={patientName} from={data.from} to={data.to} />
      {levels.map((level) => (
        <LevelReport key={level.levelId ?? ''} level={level} data={data} />
      ))}
      <Notes
        notes={[data.scoringNote, data.truncated ? 'This is a very long history. Only the newest sessions are counted here.' : null]}
      />
    </>
  );
}

function LevelReport({ level, data }: { level: GameLevel; data: GameAnalytics }) {
  const changes = settingMarks(level);
  const shared = { report: true, period: data, verdict: level.verdict } as const;
  const marks = changes.length > MARKS_SHOWN ? [] : changes;
  return (
    <>
      <Part>
        <div className="flex items-center gap-3 border-t border-[var(--doc-border)] pt-4">
          <PartTitle>{level.levelName}</PartTitle>
          <VerdictPill verdict={level.verdict} />
        </div>
        <p className={`mt-1 ${MUTED}`}>
          {VERDICTS[level.verdict].help} {plural(level.now.sessions, 'session')} in this period, {level.before.sessions} in the one before.
          {level.inPlan ? '' : ' This level is not in the plan.'}
        </p>
        <SessionChart
          {...shared}
          title={level.accuracyLabel}
          points={level.points.map((point) => ({ ...point, value: point.accuracy }))}
          format={percent}
          unit="%"
          full
          before={level.before.accuracy}
          now={level.now.accuracy}
          better="higher"
          marks={marks}
        />
        <SessionChart
          {...shared}
          title={level.timeLabel}
          points={level.points.map((point) => ({ ...point, value: point.timeSec }))}
          format={seconds}
          unit="s"
          before={level.before.timeSec}
          now={level.now.timeSec}
          better="lower"
          marks={marks}
        />
      </Part>
      {changes.length > 0 ? (
        <Part>
          <p className="text-[13px] font-semibold">Settings changed</p>
          <ul className="text-[13px] leading-[20px]">
            {changes.map((change) => (
              <li key={change.day}>
                {insightDayLabel(change.day)}: {change.lines.join(', ')}
              </li>
            ))}
          </ul>
        </Part>
      ) : null}
      {level.measures.map((measure) => (
        <Part key={measure.id}>
          <SessionChart
            {...shared}
            title={measure.label}
            points={level.points.map((point, index) => ({ ...point, value: measure.values[index] }))}
            format={measureFormat(measure)}
            unit={measure.unit}
            before={measure.before}
            now={measure.now}
            better={measure.better}
          />
          <p className="mt-1 text-[12px] leading-[18px] text-[var(--doc-muted)]">{measure.meaning}</p>
        </Part>
      ))}
      <Table
        title="Sessions"
        widths={['34%', '22%', '24%', '20%']}
        headings={['Date', level.accuracyLabel, level.timeLabel, 'Playing time']}
        rows={level.sessions.map((session) => [
          `${insightDayLabel(session.day)}, ${new Date(session.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}${session.earlier ? ' (earlier scoring)' : ''}`,
          percent(session.accuracy),
          seconds(session.timeSec),
          seconds(session.durationSec),
        ])}
      />
    </>
  );
}
