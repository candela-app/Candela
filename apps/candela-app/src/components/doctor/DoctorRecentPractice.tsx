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
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import { EmptyCard, FIELD, FilterTabs, PageHeading, TABLE_HEAD } from '@/components/admin/AdminUi';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import { dayName, plural, practiceTime } from '@/components/patient/PatientUi';
import { Loaded } from '@/components/super-admin/Loaded';
import { PatientName, gameAndLevel, patientPath, shortDate } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { moduleName } from './DoctorPatientAssignments';
import { doctorPath } from './sections';

const PERIOD_LABELS: Record<PracticeDays, string> = { 1: 'Today', 7: 'Last 7 days', 30: 'Last 30 days' };

const periodQuery = (days: PracticeDays) => `days=${days}&timeZone=${encodeURIComponent(resolvedTimeZone())}`;
const dayOf = (iso: string | number) => calendarDayKey(new Date(iso).toISOString(), resolvedTimeZone());
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

function whenLabel(iso: string): string {
  const day = dayOf(iso);
  if (day === dayOf(Date.now())) return 'Today';
  return day === dayOf(Date.now() - DAY_MS) ? 'Yesterday' : shortDate(iso);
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
  return (
    <>
      <PageHeading title="Recent practice" description="Who has practised lately. Open a Spark to see their sessions." />
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        {(data) => <PracticeTable data={data} days={days} search={search.trim().toLowerCase()} />}
      </Loaded>
    </>
  );
}

function PracticeTable({ data, days, search }: { data: RecentPractice; days: PracticeDays; search: string }) {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const found = search ? data.patients.filter(({ name }) => name.toLowerCase().includes(search)) : data.patients;
  const table = useTable(found, columns(days));
  const toggle = (id: string) => setOpenIds((ids) => (ids.includes(id) ? ids.filter((open) => open !== id) : [...ids, id]));
  const shows = (key: string) => table.columns.some((column) => column.key === key);

  return (
    <>
      {data.patients.length === 0 ? (
        <EmptyCard>Nobody has practised {days === 1 ? 'today' : `in the last ${days} days`}.</EmptyCard>
      ) : found.length === 0 ? (
        <EmptyCard>Nobody with this name practised in this period.</EmptyCard>
      ) : (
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
                              <PatientName name={row.name} detail={row.organizationName} />
                            </button>
                          </td>
                          <td className="px-3 py-3 sm:whitespace-nowrap sm:px-4">
                            {whenLabel(row.lastPracticeAt)}, <span className="tabular-nums">{clock(row.lastPracticeAt)}</span>
                            <span className="block text-[12px] text-[var(--doc-muted)] sm:hidden">{plural(row.sessions, 'session')}</span>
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
      )}
      {data.withoutPractice > 0 ? (
        <p className="text-[13px] text-[var(--doc-muted)]">
          {plural(data.withoutPractice, 'Spark')} did not practise {days === 1 ? 'today' : 'in this period'}.{' '}
          <Link href={doctorPath('review')} className="font-semibold text-[var(--doc-primary)] hover:underline">
            Open Sparks to review
          </Link>
        </p>
      ) : null}
    </>
  );
}

function PatientSessions({ patient, days }: { patient: PatientPractice; days: PracticeDays }) {
  return (
    <Loaded<CaseloadSession[]> path={`/api/doctors/me/recent-practice/${patient.id}?${periodQuery(days)}`}>
      {(sessions) => (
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
            className="inline-block font-semibold text-[var(--doc-primary)] hover:underline"
          >
            See all sessions
          </Link>
        </div>
      )}
    </Loaded>
  );
}
