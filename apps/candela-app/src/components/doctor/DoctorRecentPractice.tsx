'use client';

import {
  DAY_MS,
  PRACTICE_DAYS,
  calendarDayKey,
  resolvedTimeZone,
  type CaseloadSession,
  type PatientPractice,
  type PracticeDays,
  type RecentPractice,
  type TableColumn,
} from '@candela/shared';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import { EmptyCard, FIELD, FilterTabs, PageHeading, TABLE_HEAD } from '@/components/admin/AdminUi';
import { initials } from '@/components/admin/admin-types';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import { dayName, plural, practiceTime } from '@/components/patient/PatientUi';
import { Loaded } from '@/components/super-admin/Loaded';
import { ICON_BUTTON, PatientName, gameAndLevel, patientPath } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { moduleName } from './DoctorPatientAssignments';
import { doctorPath } from './sections';

/** The most sessions under an open Spark on a phone. */
const PHONE_SESSIONS = 5;

const PERIOD_LABELS: Record<PracticeDays, string> = { 1: 'Today', 7: 'Last 7 days', 30: 'Last 30 days' };
const SHORT_LABELS: Record<PracticeDays, string> = { 1: 'Today', 7: '7 days', 30: '30 days' };

const periodQuery = (days: PracticeDays) => `days=${days}&timeZone=${encodeURIComponent(resolvedTimeZone())}`;
const dayOf = (iso: string | number) => calendarDayKey(new Date(iso).toISOString(), resolvedTimeZone());
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The period is 30 days at most, so the year says nothing. */
const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

function whenLabel(iso: string): string {
  const day = dayOf(iso);
  if (day === dayOf(Date.now())) return 'Today';
  return day === dayOf(Date.now() - DAY_MS) ? 'Yesterday' : shortDay(iso);
}

function columns(days: PracticeDays): TableColumn<PatientPractice>[] {
  const all: TableColumn<PatientPractice>[] = [
    { key: 'name', label: 'Spark', value: (row) => row.name },
    {
      key: 'last',
      label: 'Last practice',
      kind: 'date',
      value: (row) => whenLabel(row.lastPracticeAt),
      sort: (row) => Date.parse(row.lastPracticeAt),
    },
    { key: 'sessions', label: 'Sessions', kind: 'number', value: (row) => String(row.sessions), sort: (row) => row.sessions },
    {
      key: 'days',
      label: 'Days practised',
      kind: 'number',
      value: (row) => `${row.daysPractised} of ${days}`,
      sort: (row) => row.daysPractised,
    },
    { key: 'games', label: 'Games', kind: 'number', value: (row) => row.gameIds.map(moduleName), sort: (row) => row.gameIds.length },
  ];
  // Everyone in today's list practised on 1 day of 1.
  return days === 1 ? all.filter(({ key }) => key !== 'days') : all;
}

/** Columns that do not fit on a phone. */
const HIDDEN: Record<string, string> = { sessions: 'hidden sm:table-cell', days: 'hidden md:table-cell', games: 'hidden lg:table-cell' };

const FIRST_DAYS: PracticeDays = 7;
const practicePath = (days: PracticeDays) => `/api/doctors/me/recent-practice?${periodQuery(days)}`;
export const recentPracticePath = () => practicePath(FIRST_DAYS);

export function DoctorRecentPractice() {
  const [days, setDays] = useState<PracticeDays>(FIRST_DAYS);
  const [search, setSearch] = useState('');
  // On a phone the search takes the place of the period buttons.
  const [searching, setSearching] = useState(false);
  const closeSearch = () => {
    setSearching(false);
    setSearch('');
  };
  return (
    <>
      <div className="max-sm:[&_p]:hidden">
        <PageHeading title="Recent practice" description="Who has practised lately. Open a Spark to see their sessions." />
      </div>
      <div className="flex items-center gap-2 sm:hidden">
        {searching ? (
          <input
            type="search"
            // 16px text: an iPhone zooms the page in on a smaller field.
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') closeSearch();
            }}
            placeholder="Search name"
            aria-label="Search Sparks"
            className={`${FIELD} min-w-0 flex-1 !text-[16px] [&::-webkit-search-cancel-button]:hidden`}
          />
        ) : (
          <div role="group" aria-label="Period" className="flex min-w-0 flex-1 gap-1.5">
            {PRACTICE_DAYS.map((period) => (
              <button
                key={period}
                type="button"
                aria-pressed={period === days}
                onClick={() => setDays(period)}
                className={`min-h-[40px] cursor-pointer whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--doc-primary)] ${
                  period === days
                    ? 'border-[var(--doc-primary)] bg-[var(--doc-primary)] text-white'
                    : 'border-[var(--doc-border)] bg-white text-[var(--doc-text)]'
                }`}
              >
                {SHORT_LABELS[period]}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          aria-label={searching ? 'Close search' : 'Search this list'}
          onClick={searching ? closeSearch : () => setSearching(true)}
          className={ICON_BUTTON}
        >
          {searching ? <X aria-hidden className="size-[18px]" /> : <Search aria-hidden className="size-[18px]" />}
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 max-sm:hidden">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name"
          aria-label="Search Sparks"
          className={`${FIELD} w-full sm:w-[320px]`}
        />
        <FilterTabs
          label="Period"
          value={String(days)}
          onChange={(value) => setDays(PRACTICE_DAYS.find((period) => String(period) === value)!)}
          options={PRACTICE_DAYS.map((period) => ({ value: String(period), label: PERIOD_LABELS[period] }))}
        />
      </div>
      <Loaded<RecentPractice> key={days} path={practicePath(days)}>
        {(data) => {
          const words = search.trim().toLowerCase();
          const found = words ? data.patients.filter(({ name }) => name.toLowerCase().includes(words)) : data.patients;
          const manyClinics = new Set(data.patients.map(({ organizationName }) => organizationName)).size > 1;
          return (
            <>
              <div className={words ? 'max-sm:hidden' : undefined}>
                <Summary data={data} days={days} />
              </div>
              {data.patients.length === 0 ? null : found.length === 0 ? (
                <EmptyCard>Nobody with this name practised in this period.</EmptyCard>
              ) : (
                <>
                  <PracticeList patients={found} days={days} manyClinics={manyClinics} />
                  <div className="max-sm:hidden">
                    <PracticeTable patients={found} days={days} manyClinics={manyClinics} />
                  </div>
                </>
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/** How many of the Sparks who can play did so. */
function Summary({ data, days }: { data: RecentPractice; days: PracticeDays }) {
  const practised = data.patients.length;
  const total = practised + data.withoutPractice;
  if (total === 0) return <EmptyCard>No Sparks have joined yet.</EmptyCard>;
  return (
    <section aria-label="Summary" className={`${styles.card} px-4 pt-4 sm:px-5 ${data.withoutPractice > 0 ? 'pb-1.5' : 'pb-4'}`}>
      <p className="text-[14px] leading-7">
        <span className="text-[24px] font-semibold tabular-nums">{practised}</span> of{' '}
        <span className="tabular-nums">{plural(total, 'Spark')}</span> practised{days === 1 ? ' today' : <span className="max-sm:hidden"> in the last {days} days</span>}
      </p>
      <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--doc-primary-soft)]">
        <div className="h-full rounded-full bg-[var(--doc-primary)]" style={{ width: `${(practised / total) * 100}%` }} />
      </div>
      {data.withoutPractice > 0 ? (
        <Link
          href={doctorPath('review')}
          className={`${styles.rowLink} mt-1 flex min-h-[44px] items-center justify-between gap-3 text-[13px]`}
        >
          <span>
            <span className="font-semibold tabular-nums">{data.withoutPractice}</span> did not practise
          </span>
          <span className="flex items-center gap-1 font-semibold text-[var(--doc-primary)]">
            Sparks to review
            <ChevronRight aria-hidden className="size-[18px]" />
          </span>
        </Link>
      ) : null}
    </section>
  );
}

type ListProps = { patients: PatientPractice[]; days: PracticeDays; manyClinics: boolean };

/** On a phone: the Sparks under the day they last practised, latest first. */
function PracticeList({ patients, days, manyClinics }: ListProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const groupOf = ({ lastPracticeAt }: PatientPractice) => {
    const label = whenLabel(lastPracticeAt);
    return label === 'Today' || label === 'Yesterday' ? label : 'Earlier';
  };
  return (
    <div className="space-y-4 sm:hidden">
      {['Today', 'Yesterday', 'Earlier'].map((group) => {
        const rows = patients.filter((patient) => groupOf(patient) === group);
        if (rows.length === 0) return null;
        return (
          <section key={group} aria-label={group}>
            {days === 1 ? null : <h2 className="mb-1.5 text-[14px] font-semibold">{group}</h2>}
            <ul className={`${styles.card} divide-y divide-[var(--doc-border)] px-4`}>
              {rows.map((patient) => {
                const open = openId === patient.id;
                return (
                  <li key={patient.id}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenId(open ? null : patient.id)}
                      className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 rounded-lg py-2 text-left focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
                    >
                      <span
                        aria-hidden
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[12px] font-semibold text-[var(--doc-primary)]"
                      >
                        {initials(patient.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-[14px] font-semibold leading-5">{patient.name}</span>
                        <span className="block text-[12px] leading-4 tabular-nums text-[var(--doc-muted)]">
                          {plural(patient.sessions, 'session')}
                          {days === 1 ? '' : `, ${patient.daysPractised} of ${days} days`}
                        </span>
                        {manyClinics ? (
                          <span className="block truncate text-[12px] leading-4 text-[var(--doc-muted)]">{patient.organizationName}</span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-[13px] tabular-nums text-[var(--doc-muted)]">
                        {group === 'Earlier' ? shortDay(patient.lastPracticeAt) : clock(patient.lastPracticeAt)}
                      </span>
                      <ChevronDown
                        aria-hidden
                        className={`-ml-1 size-[18px] shrink-0 text-[var(--doc-muted)] transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {open ? (
                      <div className="pb-2 text-[13px]">
                        <PatientSessions patient={patient} days={days} limit={PHONE_SESSIONS} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function PracticeTable({ patients, days, manyClinics }: ListProps) {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const table = useTable(patients, columns(days));
  const toggle = (id: string) => setOpenIds((ids) => (ids.includes(id) ? ids.filter((open) => open !== id) : [...ids, id]));
  const shows = (key: string) => table.columns.some((column) => column.key === key);

  return (
    <div>
      <FilterNote table={table} />
      <AlphabetList names={table.rows.map(({ name }) => name)} enabled={table.sort?.key === 'name'}>
        <section aria-label="Sparks who practised" className={`${styles.card} overflow-x-auto`}>
          <table className="w-full text-left text-[13px]">
            <thead className={TABLE_HEAD}>
              <tr>
                {table.columns.map(({ key }) => (
                  <ColumnHead
                    key={key}
                    table={table}
                    column={key}
                    className={`px-3 py-3 font-semibold sm:px-4 ${HIDDEN[key] ?? ''}`}
                  />
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--doc-border)]">
              <NoRows table={table} />
              {table.rows.map((row) => {
                const isOpen = openIds.includes(row.id);
                const games = row.gameIds.map(moduleName);
                return (
                  <Fragment key={row.id}>
                    <tr
                      {...letterRow(row.name)}
                      onClick={() => toggle(row.id)}
                      className={`cursor-pointer transition-colors hover:bg-[var(--doc-surface-subtle)] ${isOpen ? 'bg-[var(--doc-surface-subtle)]' : ''}`}
                    >
                      <td className="max-w-[200px] px-3 py-3 sm:max-w-[260px] sm:px-4">
                        {/* The click goes on to the row. */}
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
                        >
                          <ChevronRight
                            aria-hidden
                            className={`size-4 shrink-0 text-[var(--doc-muted)] transition-transform ${isOpen ? 'rotate-90' : ''}`}
                          />
                          <PatientName name={row.name} detail={manyClinics ? row.organizationName : undefined} />
                        </button>
                      </td>
                      <td className="px-3 py-3 sm:whitespace-nowrap sm:px-4">
                        {whenLabel(row.lastPracticeAt)}, <span className="tabular-nums">{clock(row.lastPracticeAt)}</span>
                      </td>
                      <td className={`px-4 py-3 tabular-nums ${HIDDEN.sessions}`}>{row.sessions}</td>
                      {shows('days') ? (
                        <td className={`px-4 py-3 tabular-nums ${HIDDEN.days}`}>
                          {row.daysPractised} of {days}
                        </td>
                      ) : null}
                      <td className={`max-w-[260px] px-4 py-3 ${HIDDEN.games}`} title={games.join(', ')}>
                        {games.slice(0, 2).join(', ')}
                        {games.length > 2 ? ` and ${games.length - 2} more` : ''}
                      </td>
                    </tr>
                    {isOpen ? (
                      <tr>
                        <td colSpan={table.columns.length} className="bg-[var(--doc-surface-subtle)] px-3 py-4 sm:pl-10 sm:pr-4">
                          <PatientSessions patient={row} days={days} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </section>
      </AlphabetList>
    </div>
  );
}

function PatientSessions({ patient, days, limit }: { patient: PatientPractice; days: PracticeDays; limit?: number }) {
  return (
    <Loaded<CaseloadSession[]> path={`/api/doctors/me/recent-practice/${patient.id}?${periodQuery(days)}`}>
      {(all) => {
        const sessions = all.slice(0, limit);
        return (
          <div className="space-y-3">
            <div className="gap-12 lg:columns-2">
            {Array.from(new Set(sessions.map(({ recordedAt }) => dayOf(recordedAt)))).map((day) => (
              <section key={day} aria-label={dayName(day)} className="mb-3 break-inside-avoid">
                <h3 className="text-[12px] font-semibold text-[var(--doc-muted)]">{dayName(day)}</h3>
                <ul>
                  {sessions
                    .filter(({ recordedAt }) => dayOf(recordedAt) === day)
                    .map((session) => (
                      <li key={session.id} className="flex items-baseline gap-4 py-1">
                        <span className="w-10 shrink-0 tabular-nums text-[var(--doc-muted)]">{clock(session.recordedAt)}</span>
                        <span className="min-w-0 flex-1">{gameAndLevel(session.gameId, session.levelId)}</span>
                        <span className="shrink-0 tabular-nums text-[var(--doc-muted)]">{practiceTime(session.durationSec)}</span>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
            </div>
            {sessions.length < patient.sessions ? (
              <p className="text-[12px] text-[var(--doc-muted)]">
                Showing the latest {sessions.length} of {patient.sessions}.
              </p>
            ) : null}
            <Link
              href={patientPath(patient.id, 'sessions')}
              aria-label={`See all sessions of ${patient.name}`}
              className="inline-flex min-h-[40px] items-center font-semibold text-[var(--doc-primary)] hover:underline"
            >
              See all sessions
            </Link>
          </div>
        );
      }}
    </Loaded>
  );
}
