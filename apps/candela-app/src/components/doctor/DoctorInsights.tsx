'use client';

import {
  DAY_PARTS,
  resolvedTimeZone,
  type CaseloadPatient,
  type DoctorInsights as DoctorInsightsData,
  type GameTotals,
  type PracticeTimes,
  type WeekComparison,
} from '@candela/shared';
import { ChevronRight, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { EmptyCard, PageHeading } from '@/components/admin/AdminUi';
import { plural } from '@/components/patient/PatientUi';
import { ColumnChart, NAVY } from '@/components/super-admin/Charts';
import { WeeksChart } from '@/components/super-admin/InsightCards';
import { Loaded } from '@/components/super-admin/Loaded';
import { patientPath } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { moduleName } from './DoctorPatientAssignments';

const CHANGES_SHOWN = 3;
const GAMES_SHOWN = 5;
/** With fewer sessions than this in either week, "more" or "fewer" says little. */
const MIN_WEEK_SESSIONS = 5;
/** A smaller difference than this share of the week before counts as the same. */
const SAME_SHARE = 0.1;
/** With fewer Sparks than this, a low share says little about the game. */
const MIN_PRESCRIBED = 3;
/** With fewer sessions than this, there is no usual time yet. */
const MIN_TIMED_SESSIONS = 20;

const DAY_PART_WORDS = ['in the morning', 'in the afternoon', 'in the evening', 'at night'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const insightsPath = () => `/api/doctors/me/insights?timeZone=${encodeURIComponent(resolvedTimeZone())}`;

/** Patterns over all of a doctor's Sparks. Each card opens with its answer. Lists of names to act on are on other pages. */
export function DoctorInsights() {
  const path = useMemo(insightsPath, []);
  return (
    <>
      <div className="max-sm:[&_p]:hidden">
        <PageHeading title="Insights" description="All your Sparks at a glance. Results are on each Spark’s page." />
      </div>
      <Loaded<DoctorInsightsData> path={path}>
        {(data) =>
          data.patients.length === 0 ? (
            <EmptyCard>Insights appear here once you have Sparks.</EmptyCard>
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
              <WeekCard data={data} />
              <ChangesCard patients={data.patients} />
              <GamesCard games={data.games} />
              <TimesCard times={data} />
            </div>
          )
        }
      </Loaded>
    </>
  );
}

function Card({ topic, answer, className = '', children }: { topic: string; answer: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={topic} className={`${styles.card} min-w-0 p-4 sm:p-6 ${className}`}>
      <p className="text-[13px] font-medium text-[var(--doc-muted)]">{topic}</p>
      <h2 className="mt-0.5 text-pretty text-[19px] font-semibold leading-6">{answer}</h2>
      {children}
    </section>
  );
}

function weekAnswer({ now, before }: WeekComparison): string {
  if (now === 0 && before === 0) return 'No practice in the last two weeks';
  if (Math.max(now, before) < MIN_WEEK_SESSIONS) return 'Only a little practice so far';
  if (Math.abs(now - before) <= before * SAME_SHARE) return 'About as much practice as the week before';
  return now > before ? 'More practice than the week before' : 'Less practice than the week before';
}

function WeekCard({ data }: { data: DoctorInsightsData }) {
  const { sessions, practising, weeks } = data;
  return (
    <Card topic="Last 7 days" answer={weekAnswer(sessions)} className="lg:col-span-2">
      <div className="lg:mt-3 lg:grid lg:grid-cols-[240px_1fr] lg:gap-10">
        <dl className="grid grid-cols-2 gap-4 max-lg:mt-3 lg:grid-cols-1 lg:content-start">
          {[
            { label: 'Sessions', count: sessions },
            { label: 'Sparks practised', count: practising },
          ].map(({ label, count }) => (
            <div key={label}>
              <dt className="text-[13px] text-[var(--doc-muted)]">{label}</dt>
              <dd className="tabular-nums">
                <span className="text-[26px] font-semibold leading-8">{count.now}</span>
                <span className="ml-1.5 text-[13px] text-[var(--doc-muted)]">was {count.before}</span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="min-w-0 max-lg:mt-4 max-lg:border-t max-lg:border-[var(--doc-border)] max-lg:pt-3">
          <h3 className="text-[14px] font-semibold">Sparks practising each week</h3>
          <p className="text-[12px] text-[var(--doc-muted)]">From Monday to Sunday. The last week is not over yet.</p>
          <WeeksChart weeks={weeks} count="practised" empty="Nobody practised in the last 8 weeks." />
        </div>
      </div>
    </Card>
  );
}

const changeOf = (patient: CaseloadPatient) => patient.sessionsLast7Days - patient.sessionsPrevious7Days;

function changesAnswer(less: number, more: number): string {
  if (less === 0 && more === 0) return 'Nobody changed';
  if (more === 0) return `${plural(less, 'Spark')} practised less`;
  if (less === 0) return `${plural(more, 'Spark')} practised more`;
  return `${less} practised less, ${more} practised more`;
}

function ChangesCard({ patients }: { patients: CaseloadPatient[] }) {
  const [all, setAll] = useState(false);
  const changed = patients
    .filter((patient) => changeOf(patient) !== 0)
    .sort((a, b) => Math.abs(changeOf(b)) - Math.abs(changeOf(a)) || a.name.localeCompare(b.name));
  const less = changed.filter((patient) => changeOf(patient) < 0);
  const more = changed.filter((patient) => changeOf(patient) > 0);
  return (
    <Card topic="Who changed most" answer={changesAnswer(less.length, more.length)} className="lg:col-span-2">
      {changed.length > 0 ? (
        <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Sessions in the 7 days before → in the last 7 days</p>
      ) : null}
      <div className={less.length > 0 && more.length > 0 ? 'lg:grid lg:grid-cols-2 lg:gap-12' : undefined}>
        <ChangeList title="Less" icon={TrendingDown} patients={all ? less : less.slice(0, CHANGES_SHOWN)} />
        <ChangeList title="More" icon={TrendingUp} patients={all ? more : more.slice(0, CHANGES_SHOWN)} />
      </div>
      {Math.max(less.length, more.length) > CHANGES_SHOWN ? (
        <ShowAll all={all} count={changed.length} onToggle={() => setAll(!all)} />
      ) : null}
    </Card>
  );
}

function ChangeList({ title, icon: Icon, patients }: { title: string; icon: LucideIcon; patients: CaseloadPatient[] }) {
  if (patients.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="flex items-center gap-1.5 text-[13px] font-semibold">
        <Icon aria-hidden className="size-4 text-[var(--doc-muted)]" />
        {title}
      </h3>
      <ul className="divide-y divide-[var(--doc-border)]">
        {patients.map((patient) => (
          <li key={patient.id}>
            <Link
              href={patientPath(patient.id, 'sessions')}
              className={`${styles.rowLink} flex min-h-[44px] items-center gap-3 py-1.5 text-[14px]`}
            >
              <span className="min-w-0 flex-1 break-words leading-5">{patient.name}</span>
              <span aria-hidden className="shrink-0 whitespace-nowrap text-[13px] tabular-nums text-[var(--doc-muted)]">
                {patient.sessionsPrevious7Days} →{' '}
                <span className="font-semibold text-[var(--doc-text)]">{patient.sessionsLast7Days}</span>
              </span>
              <span className="sr-only">
                {plural(patient.sessionsLast7Days, 'session')}, was {patient.sessionsPrevious7Days}
              </span>
              <ChevronRight aria-hidden className="-ml-1.5 size-[18px] shrink-0 text-[var(--doc-muted)]" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const shareOf = (game: GameTotals) => game.prescribedPlayed / game.prescribedTo;
/** Enough Sparks have the game to say something about it. */
const isCounted = (game: GameTotals) => game.prescribedTo >= MIN_PRESCRIBED;

function gamesAnswer(prescribed: GameTotals[]): string {
  if (prescribed.length === 0) return 'No game is in a plan yet';
  const skipped = prescribed.filter((game) => isCounted(game) && shareOf(game) < 0.5);
  if (skipped.length === 1) return `Fewer than half play ${moduleName(skipped[0].gameId)}`;
  if (skipped.length > 1) return `${skipped.length} games are played by fewer than half`;
  return prescribed.every(isCounted) ? 'At least half play each game' : 'Who plays the games in their plan';
}

/** The least played first. A game that very few Sparks have comes after the others. */
function GamesCard({ games }: { games: GameTotals[] }) {
  const [all, setAll] = useState(false);
  const prescribed = games
    .filter((game) => game.prescribedTo > 0)
    .sort((a, b) => Number(isCounted(b)) - Number(isCounted(a)) || shareOf(a) - shareOf(b) || b.prescribedTo - a.prescribedTo);
  return (
    <Card topic="Games" answer={gamesAnswer(prescribed)}>
      {prescribed.length === 0 ? (
        <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Games appear here once you add them to a plan.</p>
      ) : (
        <p className="mt-0.5 text-pretty text-[13px] text-[var(--doc-muted)]">
          Sparks with the game in their plan, and how many of them played it in the last 30 days
        </p>
      )}
      <ul className="mt-3 space-y-3">
        {(all ? prescribed : prescribed.slice(0, GAMES_SHOWN)).map((game) => (
          <li key={game.gameId}>
            <div className="flex items-baseline justify-between gap-3 text-[14px]">
              <span className="min-w-0 break-words">{moduleName(game.gameId)}</span>
              <span className="shrink-0 text-[13px] tabular-nums text-[var(--doc-muted)]">
                <span className="font-semibold text-[var(--doc-text)]">{game.prescribedPlayed}</span> of {game.prescribedTo}
              </span>
            </div>
            <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--doc-primary-soft)]">
              <div className="h-full rounded-full bg-[var(--doc-primary)]" style={{ width: `${shareOf(game) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      {prescribed.length > GAMES_SHOWN ? <ShowAll all={all} count={prescribed.length} onToggle={() => setAll(!all)} /> : null}
    </Card>
  );
}

function timesAnswer(dayParts: number[], total: number): string {
  if (total === 0) return 'Nobody practised in the last 30 days';
  if (total < MIN_TIMED_SESSIONS) return 'Too little practice to see a usual time';
  const top = Math.max(...dayParts);
  if (top / total < 0.4) return 'At different times of the day';
  return `${top / total > 0.5 ? 'Mostly' : 'Most often'} ${DAY_PART_WORDS[dayParts.indexOf(top)]}`;
}

function TimesCard({ times }: { times: PracticeTimes }) {
  const { dayParts, weekdays } = times;
  const total = dayParts.reduce((sum, sessions) => sum + sessions, 0);
  const busiest = Math.max(...weekdays);
  const busiestDays = WEEKDAYS.filter((_, index) => weekdays[index] === busiest);
  return (
    <Card topic="When they practise" answer={timesAnswer(dayParts, total)}>
      {total > 0 ? (
        <>
          <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Sessions in the last 30 days, by your local time</p>
          <ColumnChart
            series={[{ label: 'Sessions', color: NAVY }]}
            columns={DAY_PARTS.map((label, index) => ({ id: label, label, short: label.split(' (')[0], values: [dayParts[index]] }))}
          />
        </>
      ) : null}
      {total >= MIN_TIMED_SESSIONS && busiestDays.length === 1 ? (
        <p className="mt-3 border-t border-[var(--doc-border)] pt-3 text-[13px] text-[var(--doc-muted)]">
          Busiest day: <span className="font-semibold text-[var(--doc-text)]">{busiestDays[0]}</span>
        </p>
      ) : null}
    </Card>
  );
}

function ShowAll({ all, count, onToggle }: { all: boolean; count: number; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={all}
      onClick={onToggle}
      className="-mb-2 mt-2 min-h-[44px] w-full cursor-pointer text-[13px] font-semibold text-[var(--doc-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
    >
      {all ? 'Show fewer' : `Show all ${count}`}
    </button>
  );
}
