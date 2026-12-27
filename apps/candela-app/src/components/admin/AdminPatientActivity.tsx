'use client';

import {
  PRACTICE_STATUSES,
  calendarDayKey,
  practiceStatus,
  resolvedTimeZone,
  type HospitalPatientActivity,
  type PracticeStatus,
  type TableColumn,
} from '@candela/shared';
import { useMemo } from 'react';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { GOLD, NEUTRAL, RingChart, STEPS } from '@/components/super-admin/Charts';
import { Loaded } from '@/components/super-admin/Loaded';
import { Badge, EmptyCard, PageHeading, TABLE_HEAD } from './AdminUi';
import { doctorDisplayName, formatDate } from './admin-types';

const COLORS = [STEPS[0], GOLD, STEPS[1], STEPS[2], NEUTRAL];
const TONES: Record<PracticeStatus, 'success' | 'warning' | 'neutral'> = {
  'Practised this week': 'success',
  'Stopped for a week or more': 'warning',
  'Stopped for a month or more': 'warning',
  'Never practised': 'warning',
  'Invitation not accepted': 'neutral',
};

/** `counts` follows the order of `PRACTICE_STATUSES`. */
export function PracticeStatusRing({ counts }: { counts: number[] }) {
  return (
    <RingChart
      unit="Sparks"
      parts={PRACTICE_STATUSES.map((label, index) => ({ label, value: counts[index], color: COLORS[index] }))}
    />
  );
}

const showDay = (day: string) => formatDate(`${day}T00:00:00`);
const today = () => calendarDayKey(new Date().toISOString(), resolvedTimeZone());

const COLUMNS: TableColumn<HospitalPatientActivity>[] = [
  { key: 'name', label: 'Spark', value: (row) => row.name },
  { key: 'doctor', label: 'Doctor', value: (row) => (row.doctorName ? doctorDisplayName(row.doctorName) : 'No doctor') },
  {
    key: 'last',
    label: 'Last practice',
    kind: 'date',
    value: (row) => (row.lastPracticeOn ? showDay(row.lastPracticeOn) : 'Never'),
    sort: (row) => (row.lastPracticeOn ? Date.parse(row.lastPracticeOn) : null),
  },
  {
    key: 'days',
    label: 'Days in the last 30',
    kind: 'number',
    value: (row) => String(row.daysPractisedLast30),
    sort: (row) => row.daysPractisedLast30,
  },
  { key: 'status', label: 'Status', value: (row) => practiceStatus(row, today()) },
];
/** Columns that do not fit on a phone. */
const HIDDEN: Record<string, string> = { doctor: 'hidden md:table-cell', days: 'hidden sm:table-cell' };

export const patientActivityPath = () => `/api/admin/patient-activity?timeZone=${encodeURIComponent(resolvedTimeZone())}`;

export function AdminPatientActivity() {
  const path = useMemo(patientActivityPath, []);
  return (
    <>
      <PageHeading
        title="Spark activity"
        description="Who is practising and who has stopped. Results are visible only to the Spark and their doctor."
      />
      <Loaded<HospitalPatientActivity[]> path={path}>
        {(rows) => (rows.length === 0 ? <EmptyCard>No Sparks yet.</EmptyCard> : <Activity rows={rows} />)}
      </Loaded>
    </>
  );
}

function Activity({ rows }: { rows: HospitalPatientActivity[] }) {
  const table = useTable(rows, COLUMNS);
  const count = (status: PracticeStatus) => rows.filter((row) => practiceStatus(row, today()) === status).length;
  return (
    <>
      <section className={`${styles.card} p-4 sm:p-6`}>
        <h2 className="text-[16px] font-semibold">Practice now</h2>
        <PracticeStatusRing counts={PRACTICE_STATUSES.map(count)} />
      </section>
      <div>
        <FilterNote table={table} />
        <AlphabetList names={table.rows.map(({ name }) => name)} enabled={!table.sort || table.sort.key === 'name'}>
          <section aria-label="Sparks" className={`${styles.card} overflow-x-auto`}>
            <table className="w-full text-left text-[13px]">
              <thead className={TABLE_HEAD}>
                <tr>
                  {COLUMNS.map(({ key }) => (
                    <ColumnHead key={key} table={table} column={key} className={`px-3 py-3 font-semibold sm:px-5 ${HIDDEN[key] ?? ''}`} />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--doc-border)]">
                <NoRows table={table} />
                {table.rows.map((row) => {
                  const status = practiceStatus(row, today());
                  return (
                    <tr key={row.id} {...letterRow(row.name)}>
                      <td className="px-3 py-3.5 font-semibold sm:px-5">{row.name}</td>
                      <td className={`px-5 py-3.5 ${HIDDEN.doctor}`}>
                        {row.doctorName ? doctorDisplayName(row.doctorName) : <span className="text-[var(--doc-muted)]">No doctor</span>}
                      </td>
                      <td className="px-3 py-3.5 sm:whitespace-nowrap sm:px-5">
                        {row.lastPracticeOn ? showDay(row.lastPracticeOn) : <span className="text-[var(--doc-muted)]">Never</span>}
                      </td>
                      <td className={`px-5 py-3.5 tabular-nums ${HIDDEN.days}`}>{row.daysPractisedLast30}</td>
                      <td className="px-3 py-3.5 sm:px-5 [&>span]:inline-block max-sm:[&>span]:whitespace-normal max-sm:[&>span]:rounded-lg">
                        <Badge tone={TONES[status]}>{status}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </AlphabetList>
      </div>
    </>
  );
}
