'use client';

import Link from 'next/link';
import { DEFAULT_GAMES_PER_DAY, type CaseloadPatient, type TableColumn } from '@candela/shared';
import { Badge, PageHeading, TABLE_HEAD } from '@/components/admin/AdminUi';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import { Caseload, PatientName, SearchedPatients, patientPath, shortDate } from './CaseloadUi';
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
          {/* On phones each row is a small block, and the headings are a strip of filters. */}
          <table className="w-full text-left text-[13px] max-sm:block sm:min-w-[820px]">
            <thead className={`${TABLE_HEAD} max-sm:block max-sm:overflow-x-auto max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden`}>
              <tr className="max-sm:flex max-sm:w-max max-sm:px-2">
                {table.columns.map(({ key }) => (
                  <ColumnHead key={key} table={table} column={key} className="px-4 py-3 font-semibold max-sm:px-2" />
                ))}
                <th scope="col" className="px-4 py-3 max-sm:hidden">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--doc-border)] max-sm:block">
              <NoRows table={table} />
              {table.rows.map((patient) => {
                const games = patient.prescribedGameIds.map(moduleName);
                return (
                  <tr
                    key={patient.id}
                    {...letterRow(patient.name)}
                    className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-2 max-sm:px-4 max-sm:py-3.5"
                  >
                    <td className="max-w-[230px] px-4 py-3 max-sm:col-span-2 max-sm:max-w-none max-sm:p-0">
                      <PatientName name={patient.name} detail={patient.organizationName} />
                    </td>
                    <td className="max-w-[260px] px-4 py-3 max-sm:col-span-2 max-sm:max-w-none max-sm:p-0" title={games.join(', ')}>
                      {games.length === 0
                        ? '—'
                        : `${games.slice(0, 2).join(', ')}${games.length > 2 ? ` and ${games.length - 2} more` : ''}`}
                    </td>
                    <td className="px-4 py-3 tabular-nums max-sm:order-2 max-sm:p-0 max-sm:text-right max-sm:text-[12px]">
                      {patient.gamesPerDay ?? DEFAULT_GAMES_PER_DAY}
                      <span className="sm:hidden"> a day</span>
                    </td>
                    <td className="px-4 py-3 max-sm:order-1 max-sm:p-0">
                      <PlanPractice patient={patient} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--doc-muted)] max-sm:order-3 max-sm:p-0 max-sm:text-[12px]">
                      <span className="sm:hidden">Last change: </span>
                      {patient.planChangedAt ? shortDate(patient.planChangedAt) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right max-sm:order-4 max-sm:p-0">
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

export function DoctorPrescriptions() {
  return (
    <>
      <PageHeading title="Prescriptions" description="Each Spark’s current games, and how much of the plan they play." />
      <Caseload>
        {({ patients }) => (
          <SearchedPatients patients={patients} empty="You have no Sparks yet. Invite a Spark first." letters={false}>
            {(shown) => <PrescriptionTable patients={shown} />}
          </SearchedPatients>
        )}
      </Caseload>
    </>
  );
}
