'use client';

import {
  DAY_MS,
  calendarDayKey,
  resolveStrictLocalPeriod,
  resolvedTimeZone,
  type CaseloadPatient,
  type DoctorCaseloadAnalytics as DoctorCaseloadAnalyticsData,
  type StrictLocalPeriod,
} from '@candela/shared';
import { ChevronRight, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { EmptyCard, FIELD } from '@/components/admin/AdminUi';
import { initials } from '@/components/admin/admin-types';
import { plural } from '@/components/patient/PatientUi';
import { NAVY, NEUTRAL, STEPS } from '@/components/super-admin/Charts';
import { OlderData } from '@/components/super-admin/Loaded';
import { doctorCaseloadAnalyticsPath } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Caseload, ICON_BUTTON, patientPath, searchPatients, shortDate } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { DoctorPeriodControls, formatLocalDayLabel, type AnalyticsRangeChoice } from './DoctorPeriodControls';
import { SparkRing } from './SparkRing';

/** The address the Analytics page opens with. */
export const firstCaseloadAnalyticsPath = () =>
  doctorCaseloadAnalyticsPath(resolveStrictLocalPeriod({ timeZone: resolvedTimeZone() }));

/** Practice of all Sparks in a chosen period, and the way to the results of each one. */
export function DoctorCaseloadAnalytics() {
  return (
    <>
      <h1 className="text-[21px] font-semibold">Analytics</h1>
      <PeriodPractice />
      <Caseload>
        {({ patients }) =>
          patients.length === 0 ? <EmptyCard>Your Sparks appear here once you invite them.</EmptyCard> : <SparkResults patients={patients} />
        }
      </Caseload>
    </>
  );
}

function PeriodPractice() {
  const [choice, setChoice] = useState<AnalyticsRangeChoice>('30d');
  const [period, setPeriod] = useState<StrictLocalPeriod>(() => resolveStrictLocalPeriod({ timeZone: resolvedTimeZone() }));
  const load = useLoad<DoctorCaseloadAnalyticsData>(doctorCaseloadAnalyticsPath(period), {
    fallback: 'We could not load the practice of your Sparks.',
  });
  const totals = load.data;
  const practised = totals?.patientsWithCompletedSessionsCount ?? 0;
  const total = totals?.authorizedPatientCount ?? 0;
  return (
    <section aria-label="Practice of your Sparks" className={`${styles.card} p-4 sm:px-6 sm:py-5`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-[16px] font-semibold">Practice</h2>
        <DoctorPeriodControls
          choice={choice}
          period={period}
          onChange={(nextChoice, nextPeriod) => {
            setChoice(nextChoice);
            setPeriod(nextPeriod);
          }}
        />
      </div>
      <OlderData load={load} />
      {totals ? (
        <>
          <p className="mt-1 text-[14px]">
            <span className="text-[28px] font-semibold leading-9 tabular-nums">{totals.totalCompletedSessionsCount}</span>{' '}
            {totals.totalCompletedSessionsCount === 1 ? 'session' : 'sessions'}
          </p>
          {total > 0 ? (
            <>
              <p className="text-[14px] text-[var(--doc-muted)]">
                <span className="font-semibold tabular-nums text-[var(--doc-text)]">{practised}</span> of {plural(total, 'Spark')} practised
              </p>
              <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--doc-primary-soft)]">
                <div className="h-full rounded-full bg-[var(--doc-primary)]" style={{ width: `${(practised / total) * 100}%` }} />
              </div>
            </>
          ) : null}
          {choice === 'custom' ? (
            <p className="mt-2 text-[12px] text-[var(--doc-muted)]">
              {formatLocalDayLabel(period.from)} to {formatLocalDayLabel(period.to)}
            </p>
          ) : null}
        </>
      ) : load.loading ? (
        <div role="status" aria-label="Loading" className="mt-2 animate-pulse space-y-2">
          <div className="h-8 w-32 rounded bg-shell-hover" />
          <div className="h-5 w-44 rounded bg-shell-hover" />
          <div className="h-2 rounded-full bg-shell-hover" />
        </div>
      ) : (
        <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] font-medium text-[var(--doc-error-text)]">{load.error}</p>
          <button type="button" onClick={() => void load.reload()} className={`${styles.secondaryBtn} min-h-[40px]`}>
            Try again
          </button>
        </div>
      )}
    </section>
  );
}

/** Whole calendar days since the last practice, or null when there is none. */
function daysAgo({ lastPracticeAt }: CaseloadPatient): number | null {
  if (!lastPracticeAt) return null;
  const dayOf = (iso: string) => Date.parse(calendarDayKey(iso, resolvedTimeZone()));
  return Math.max(0, Math.round((dayOf(new Date().toISOString()) - dayOf(lastPracticeAt)) / DAY_MS));
}

function playedLabel(patient: CaseloadPatient): string {
  const days = daysAgo(patient);
  if (days === null) return 'Never played';
  if (days === 0) return 'Played today';
  if (days === 1) return 'Played yesterday';
  return days <= 30 ? `Played ${days} days ago` : `Played on ${shortDate(patient.lastPracticeAt!)}`;
}

type Played = 'week' | 'earlier' | 'never';

function playedGroup({ lastPracticeAt }: CaseloadPatient): Played {
  if (!lastPracticeAt) return 'never';
  return Date.now() - Date.parse(lastPracticeAt) < 7 * DAY_MS ? 'week' : 'earlier';
}

const GROUPS: Array<{ value: Played; label: string; color: string }> = [
  { value: 'week', label: 'This week', color: NAVY },
  { value: 'earlier', label: 'Earlier', color: STEPS[1] },
  { value: 'never', label: 'Never', color: NEUTRAL },
];

/** Latest practice first: that is where the new results are. */
function SparkResults({ patients }: { patients: CaseloadPatient[] }) {
  const [chosen, setChosen] = useState<Played | 'all'>('all');
  // null while the search is closed. It takes the place of the buttons and looks through every Spark.
  const [query, setQuery] = useState<string | null>(null);
  const sorted = useMemo(
    () => searchPatients(patients, '').sort((a, b) => (b.lastPracticeAt ?? '').localeCompare(a.lastPracticeAt ?? '')),
    [patients],
  );
  const groups = GROUPS.map((group) => ({
    ...group,
    count: sorted.filter((patient) => playedGroup(patient) === group.value).length,
  }));
  // The middle of the ring is about the chosen group, and about this week while all are shown.
  const middle = groups.find(({ value }) => value === chosen) ?? groups[0];
  const choices = [{ value: 'all' as const, label: 'All', color: null, count: sorted.length }, ...groups];
  const rows =
    query === null
      ? sorted.filter((patient) => chosen === 'all' || playedGroup(patient) === chosen)
      : searchPatients(patients, query);
  const openSearch = () => {
    setChosen('all');
    setQuery('');
  };
  const closeSearch = () => setQuery(null);
  return (
    <>
      {/* On a phone the search results take its place, so they stay above the keyboard. */}
      <section aria-labelledby="last-played" className={`${styles.card} p-4 sm:px-6 sm:py-5 ${query === null ? '' : 'max-sm:hidden'}`}>
        <h2 id="last-played" className="text-[16px] font-semibold">
          When Sparks last played
        </h2>
        <div className="mt-2 flex items-center gap-4 sm:gap-8">
          <SparkRing
            groups={groups}
            chosen={chosen === 'all' ? null : chosen}
            onChoose={(value) => setChosen(value === chosen ? 'all' : value)}
            count={middle.count}
            detail={[`of ${sorted.length}`, middle.label.toLowerCase()]}
          />
          <div role="group" aria-label="Show Sparks" className="grid min-w-0 flex-1 gap-0.5 lg:grid-cols-2 lg:gap-x-6">
            {choices.map(({ value, label, color, count }) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === chosen}
                disabled={count === 0}
                onClick={() => setChosen(value)}
                className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] enabled:cursor-pointer ${
                  value === chosen ? 'bg-[var(--doc-primary-soft)] font-semibold' : 'enabled:hover:bg-[var(--doc-surface-subtle)]'
                }`}
              >
                <span aria-hidden className="size-3 shrink-0 rounded-[4px]" style={color ? { backgroundColor: color } : undefined} />
                <span className="min-w-0 flex-1">{label}</span>
                <span className="font-semibold tabular-nums">{count}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
      <section aria-labelledby="spark-results" className="space-y-3">
        <div className="flex min-h-[40px] items-center justify-between gap-3">
          <h2 id="spark-results" className="text-[16px] font-semibold">
            Open a Spark’s results
          </h2>
          {patients.length > 5 && query === null ? (
            <button type="button" aria-label="Search this list" onClick={openSearch} className={ICON_BUTTON}>
              <Search aria-hidden className="size-[18px]" />
            </button>
          ) : null}
        </div>
        {query !== null ? (
          <div className="flex items-center gap-2 sm:max-w-[400px]">
            <input
              type="search"
              // 16px text: an iPhone zooms the page in on a smaller field.
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') closeSearch();
              }}
              placeholder="Search name or email"
              aria-label="Search Sparks"
              className={`${FIELD} min-w-0 flex-1 !text-[16px] [&::-webkit-search-cancel-button]:hidden`}
            />
            <button type="button" aria-label="Close search" onClick={closeSearch} className={ICON_BUTTON}>
              <X aria-hidden className="size-[18px]" />
            </button>
          </div>
        ) : null}
        {rows.length === 0 ? (
          <EmptyCard>{query ? `No Spark matches “${query.trim()}”.` : 'No Sparks here.'}</EmptyCard>
        ) : (
          <ul aria-label="Sparks" className={`${styles.card} overflow-hidden px-4 sm:px-6 lg:grid lg:grid-cols-2 lg:gap-x-12`}>
            {rows.map((patient) => (
              // Every row has a line on top. The first one falls outside the card.
              <li key={patient.id} className="-mt-px border-t border-[var(--doc-border)]">
                <Link
                  href={patientPath(patient.id, 'analytics')}
                  className={`${styles.rowLink} flex min-h-[60px] items-center gap-3 py-2`}
                >
                  <span
                    aria-hidden
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[12px] font-semibold text-[var(--doc-primary)]"
                  >
                    {initials(patient.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[14px] font-semibold leading-5">{patient.name}</span>
                    <span className="block text-[12px] leading-4 text-[var(--doc-muted)]">{playedLabel(patient)}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-[18px] shrink-0 text-[var(--doc-muted)]" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
