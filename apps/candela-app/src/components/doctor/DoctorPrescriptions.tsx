'use client';

import Link from 'next/link';
import { ChevronRight, Search, X } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_GAMES_PER_DAY, type CaseloadPatient, type TableColumn } from '@candela/shared';
import { Badge, FIELD, PageHeading, TABLE_HEAD } from '@/components/admin/AdminUi';
import { initials } from '@/components/admin/admin-types';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import { Caseload, ICON_BUTTON, PatientName, SearchedPatients, patientPath, searchPatients, shortDate } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { moduleName } from './DoctorPatientAssignments';

/** How much of the plan was played in the last 7 days. */
function PlanPractice({ patient }: { patient: CaseloadPatient }) {
  const total = patient.prescribedGameIds.length;
  if (total === 0) return <Badge tone="warning">No games yet</Badge>;
  const played = patient.planGamesPlayedLast7Days;
  return (
    <Badge tone={played === total ? 'success' : played > 0 ? 'primary' : 'neutral'}>
      {played} of {total} played this week
    </Badge>
  );
}

const PRACTICE = ['No games yet', 'Played none', 'Played some', 'Played all'];

function practiceStep(patient: CaseloadPatient): number {
  const total = patient.prescribedGameIds.length;
  if (total === 0) return 0;
  const played = patient.planGamesPlayedLast7Days;
  return played === 0 ? 1 : played < total ? 2 : 3;
}

const COLUMNS: TableColumn<CaseloadPatient>[] = [
  { key: 'name', label: 'Spark', value: (row) => row.name },
  {
    key: 'games',
    label: 'Current games',
    kind: 'number',
    value: (row) => (row.prescribedGameIds.length ? row.prescribedGameIds.map(moduleName) : ['No games']),
    sort: (row) => row.prescribedGameIds.length,
  },
  {
    key: 'day',
    label: 'A day',
    kind: 'number',
    value: (row) => String(row.gamesPerDay ?? DEFAULT_GAMES_PER_DAY),
    sort: (row) => row.gamesPerDay ?? DEFAULT_GAMES_PER_DAY,
  },
  { key: 'practice', label: 'Last 7 days', kind: 'number', value: (row) => PRACTICE[practiceStep(row)], sort: practiceStep },
  {
    key: 'changed',
    label: 'Last change',
    kind: 'date',
    value: (row) => (row.planChangedAt ? shortDate(row.planChangedAt) : 'Not changed'),
    sort: (row) => (row.planChangedAt ? Date.parse(row.planChangedAt) : null),
  },
];

function PrescriptionTable({ patients }: { patients: CaseloadPatient[] }) {
  const table = useTable(patients, COLUMNS);
  return (
    <>
      <FilterNote table={table} />
      <AlphabetList names={table.rows.map(({ name }) => name)} enabled={!table.sort || table.sort.key === 'name'}>
        <section aria-label="Prescriptions" className={`${styles.card} relative overflow-x-auto`}>
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead className={TABLE_HEAD}>
              <tr>
                {table.columns.map(({ key }) => (
                  <ColumnHead key={key} table={table} column={key} className="px-4 py-3 font-semibold" />
                ))}
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--doc-border)]">
              <NoRows table={table} />
              {table.rows.map((patient) => {
                const games = patient.prescribedGameIds.map(moduleName);
                return (
                  <tr key={patient.id} {...letterRow(patient.name)}>
                    <td className="max-w-[230px] px-4 py-3">
                      <PatientName name={patient.name} detail={patient.organizationName} />
                    </td>
                    <td className="max-w-[260px] px-4 py-3" title={games.join(', ')}>
                      {games.length === 0
                        ? '—'
                        : `${games.slice(0, 2).join(', ')}${games.length > 2 ? ` and ${games.length - 2} more` : ''}`}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{patient.gamesPerDay ?? DEFAULT_GAMES_PER_DAY}</td>
                    <td className="px-4 py-3">
                      <PlanPractice patient={patient} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--doc-muted)]">
                      {patient.planChangedAt ? shortDate(patient.planChangedAt) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={patientPath(patient.id, 'prescription')}
                        aria-label={`Open the plan of ${patient.name}`}
                        className={styles.secondaryBtn}
                      >
                        Open plan
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </AlphabetList>
    </>
  );
}

const PHONE_FILTERS = [
  { label: 'All', shows: () => true },
  { label: 'No games', shows: (patient: CaseloadPatient) => practiceStep(patient) === 0 },
  { label: 'Not played', shows: (patient: CaseloadPatient) => practiceStep(patient) === 1 },
];

/** The same Sparks on a phone: only how much of the plan they play. The rest is in the plan, one tap away. */
function PrescriptionList({ patients }: { patients: CaseloadPatient[] }) {
  const [chosen, setChosen] = useState('All');
  // null while the search is closed. It takes the place of the buttons and looks through every Spark.
  const [query, setQuery] = useState<string | null>(null);
  const filters = PHONE_FILTERS.map((filter) => ({ ...filter, count: patients.filter(filter.shows).length })).filter(
    ({ label, count }) => label === 'All' || label === chosen || count > 0,
  );
  const rows =
    query === null
      ? searchPatients(patients.filter(PHONE_FILTERS.find(({ label }) => label === chosen)!.shows), '')
      : searchPatients(patients, query);
  const showClinic = new Set(patients.map(({ organizationName }) => organizationName)).size > 1;
  const canSearch = patients.length > 5;
  const closeSearch = () => {
    setQuery(null);
    setChosen('All');
  };
  return (
    <div className="space-y-3">
      {query !== null ? (
        <div className="flex items-center gap-2">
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
            aria-label="Search prescriptions"
            className={`${FIELD} min-w-0 flex-1 !text-[16px] [&::-webkit-search-cancel-button]:hidden`}
          />
          <button type="button" aria-label="Close search" onClick={closeSearch} className={ICON_BUTTON}>
            <X aria-hidden className="size-[18px]" />
          </button>
        </div>
      ) : filters.length > 1 || canSearch ? (
        <div className="flex items-start gap-2">
          <div role="group" aria-label="Show" className="flex min-w-0 flex-1 flex-wrap gap-1">
            {filters.map(({ label, count }) => (
              <button
                key={label}
                type="button"
                aria-pressed={label === chosen}
                onClick={() => setChosen(label)}
                className={`min-h-[40px] cursor-pointer whitespace-nowrap rounded-full border px-2.5 text-[12px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--doc-primary)] ${
                  label === chosen
                    ? 'border-[var(--doc-primary)] bg-[var(--doc-primary)] text-white'
                    : 'border-[var(--doc-border)] bg-white text-[var(--doc-text)]'
                }`}
              >
                {label} <span className="ml-0.5 font-medium tabular-nums opacity-75">{count}</span>
              </button>
            ))}
          </div>
          {canSearch ? (
            <button type="button" aria-label="Search prescriptions" onClick={() => setQuery('')} className={ICON_BUTTON}>
              <Search aria-hidden className="size-[18px]" />
            </button>
          ) : null}
        </div>
      ) : null}
      <AlphabetList names={rows.map(({ name }) => name)}>
        <ul aria-label="Prescriptions" className={`${styles.card} divide-y divide-[var(--doc-border)] px-4`}>
          {rows.length === 0 ? <li className="py-6 text-center text-[13px] text-[var(--doc-muted)]">{query ? `No Spark matches “${query.trim()}”.` : 'No Sparks here.'}</li> : null}
          {rows.map((patient) => (
            <li key={patient.id} {...letterRow(patient.name)}>
              <Link
                href={patientPath(patient.id, 'prescription')}
                className={`${styles.rowLink} flex min-h-[64px] items-center gap-3 py-2`}
              >
                <span
                  aria-hidden
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[12px] font-semibold text-[var(--doc-primary)]"
                >
                  {initials(patient.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold leading-5">{patient.name}</span>
                  {showClinic ? (
                    <span className="block truncate text-[12px] leading-4 text-[var(--doc-muted)]">{patient.organizationName}</span>
                  ) : null}
                  <PlanBar patient={patient} />
                </span>
                <ChevronRight aria-hidden className="size-[18px] shrink-0 text-[var(--doc-muted)]" />
              </Link>
            </li>
          ))}
        </ul>
      </AlphabetList>
    </div>
  );
}

/** One piece for each game in the plan, filled when it was played in the last 7 days. */
function PlanBar({ patient }: { patient: CaseloadPatient }) {
  const total = patient.prescribedGameIds.length;
  if (total === 0) {
    return <span className="block text-[13px] font-medium leading-5 text-[var(--doc-warning-text)]">No games yet, add some</span>;
  }
  const played = patient.planGamesPlayedLast7Days;
  return (
    <span className="mt-0.5 flex items-center gap-2.5">
      <span aria-hidden className="flex max-w-[130px] flex-1 gap-[3px]">
        {patient.prescribedGameIds.map((gameId, index) => (
          <span
            key={gameId}
            className={`h-[7px] min-w-0 flex-1 rounded-full ${
              index >= played ? 'bg-[var(--doc-border)]' : played === total ? 'bg-emerald-600' : 'bg-[var(--doc-primary)]'
            }`}
          />
        ))}
      </span>
      <span className="shrink-0 text-[13px] leading-5 tabular-nums text-[var(--doc-muted)]">
        {played} of {total} this week
      </span>
    </span>
  );
}

export function DoctorPrescriptions() {
  return (
    <>
      <div className="max-sm:[&_p]:hidden">
        <PageHeading title="Prescriptions" description="Each Spark’s current games, and how much of the plan they play." />
      </div>
      <Caseload>
        {({ patients }) => (
          <>
            {patients.length > 0 ? (
              <div className="sm:hidden">
                <PrescriptionList patients={patients} />
              </div>
            ) : null}
            <div className={`space-y-[inherit] ${patients.length > 0 ? 'max-sm:hidden' : ''}`}>
              <SearchedPatients patients={patients} empty="You have no Sparks yet. Invite a Spark first." letters={false}>
                {(shown) => <PrescriptionTable patients={shown} />}
              </SearchedPatients>
            </div>
          </>
        )}
      </Caseload>
    </>
  );
}
