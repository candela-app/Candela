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
  { key: 'name', label: 'Patient', value: (row) => row.name },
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

export function DoctorPrescriptions() {
  return (
    <>
      <PageHeading title="Prescriptions" description="Each patient’s current games, and how much of the plan they play." />
      <Caseload>
        {({ patients }) => (
          <SearchedPatients patients={patients} empty="You have no patients yet. Invite a patient first." letters={false}>
            {(shown) => <PrescriptionTable patients={shown} />}
          </SearchedPatients>
        )}
      </Caseload>
    </>
  );
}
