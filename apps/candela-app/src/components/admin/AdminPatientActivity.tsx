'use client';

import {
  DAY_MS,
  PRACTICE_STATUSES,
  calendarDayKey,
  practiceStatus,
  resolvedTimeZone,
  type HospitalPatientActivity,
  type PracticeStatus,
  type TableColumn,
} from '@candela/shared';
import { useMemo, useState } from 'react';
import { AnswerCard } from '@/components/common/AnswerCard';
import { AlphabetList, LETTERS_FROM, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { SparkRing } from '@/components/doctor/SparkRing';
import { plural } from '@/components/patient/PatientUi';
import { GOLD, NEUTRAL, STEPS } from '@/components/super-admin/Charts';
import { Loaded } from '@/components/super-admin/Loaded';
import { ScreenHeading } from '@/components/super-admin/SuperAdminUi';
import { EmptyCard, TABLE_HEAD } from './AdminUi';
import { doctorDisplayName, formatDate } from './admin-types';

const COLORS = [STEPS[0], GOLD, STEPS[1], STEPS[2], NEUTRAL];
/** Short enough to stand next to the ring on a phone. */
const SHORT: Record<PracticeStatus, string> = {
  'Practised this week': 'This week',
  'Stopped for a week or more': 'Over a week ago',
  'Stopped for a month or more': 'Over a month ago',
  'Never practised': 'Never',
  'Invitation not accepted': 'Invitation not accepted',
};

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
];
/** Columns that do not fit on a phone. */
const HIDDEN: Record<string, string> = { doctor: 'hidden md:table-cell', days: 'hidden sm:table-cell' };

export const patientActivityPath = () => `/api/admin/patient-activity?timeZone=${encodeURIComponent(resolvedTimeZone())}`;

export function AdminPatientActivity() {
  const path = useMemo(patientActivityPath, []);
  return (
    <>
      <ScreenHeading
        title="Spark activity"
        description="Who is practising and who has stopped. Results are visible only to the Spark and their doctor."
      />
      <Loaded<HospitalPatientActivity[]> path={path}>
        {(rows) => (rows.length === 0 ? <EmptyCard>No Sparks yet.</EmptyCard> : <Activity rows={rows} />)}
      </Loaded>
    </>
  );
}

function daysAgo(day: string): string {
  const days = Math.round((Date.parse(today()) - Date.parse(day)) / DAY_MS);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
}

/** The ring and the buttons beside it choose whose names are in the list. */
function Activity({ rows }: { rows: HospitalPatientActivity[] }) {
  const [chosen, setChosen] = useState<PracticeStatus | null>(null);
  const shown = chosen ? rows.filter((row) => practiceStatus(row, today()) === chosen) : rows;
  const table = useTable(shown, COLUMNS, chosen ?? '');
  const groups = PRACTICE_STATUSES.map((value, index) => ({
    value,
    color: COLORS[index],
    count: rows.filter((row) => practiceStatus(row, today()) === value).length,
  }));
  const middle = groups.find(({ value }) => value === chosen) ?? groups[0];
  return (
    <>
      <AnswerCard topic="Practice now" answer={`${groups[0].count} of ${plural(rows.length, 'Spark')} practised this week`}>
        <div className="mt-3 flex items-center gap-3 sm:gap-8">
          <div className="max-sm:-ml-1 max-sm:scale-[0.92]">
            <SparkRing
              groups={groups}
              chosen={chosen}
              onChoose={(value) => setChosen(value === chosen ? null : value)}
              count={middle.count}
              detail={[`of ${rows.length}`]}
            />
          </div>
          <div role="group" aria-label="Show Sparks" className="grid min-w-0 flex-1 gap-0.5 lg:grid-cols-2 lg:gap-x-6">
            {groups.map(({ value, color, count }) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === chosen}
                disabled={count === 0}
                onClick={() => setChosen(value === chosen ? null : value)}
                className={`flex min-h-[40px] w-full items-center gap-2 rounded-[10px] px-2 text-left text-[13px] leading-4 focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] enabled:cursor-pointer ${
                  value === chosen ? 'bg-[var(--doc-primary-soft)] font-semibold' : 'enabled:hover:bg-[var(--doc-surface-subtle)]'
                }`}
              >
                <span aria-hidden className="size-3 shrink-0 rounded-[4px]" style={{ background: color }} />
                <span className="min-w-0 flex-1">{SHORT[value]}</span>
                <span className="font-semibold tabular-nums">{count}</span>
              </button>
            ))}
          </div>
        </div>
      </AnswerCard>
      <div>
        <div className="mb-2 flex min-h-[40px] items-center justify-between gap-3">
          <h2 className="text-[16px] font-semibold">
            {chosen ?? 'All Sparks'} <span className="font-medium tabular-nums text-[var(--doc-muted)]">{shown.length}</span>
          </h2>
          {chosen ? (
            <button type="button" onClick={() => setChosen(null)} className={styles.secondaryBtn}>
              Show all
            </button>
          ) : null}
        </div>
        <FilterNote table={table} />
        <AlphabetList names={table.rows.map(({ name }) => name)} enabled={table.rows.length > LETTERS_FROM && (!table.sort || table.sort.key === 'name')}>
          <section aria-label="Sparks" className={`${styles.card} overflow-hidden`}>
            <table className="w-full text-left text-[13px]">
              <thead className={`${TABLE_HEAD} max-sm:hidden`}>
                <tr>
                  {COLUMNS.map(({ key }) => (
                    <ColumnHead key={key} table={table} column={key} className={`px-5 py-3 font-semibold ${HIDDEN[key] ?? ''}`} />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--doc-border)]">
                <NoRows table={table} />
                {table.rows.map((row) => (
                  <tr key={row.id} {...letterRow(row.name)}>
                    <td className="px-4 py-2.5 sm:px-5">
                      <p className="break-words text-[14px] font-semibold leading-5">{row.name}</p>
                      <p className="mt-0.5 text-[12px] leading-4 text-[var(--doc-muted)] md:hidden">
                        {row.doctorName ? doctorDisplayName(row.doctorName) : 'No doctor'}
                      </p>
                    </td>
                    <td className={`px-5 py-2.5 ${HIDDEN.doctor}`}>
                      {row.doctorName ? doctorDisplayName(row.doctorName) : <span className="text-[var(--doc-muted)]">No doctor</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 max-sm:text-right sm:px-5">
                      {row.lastPracticeOn ? (
                        daysAgo(row.lastPracticeOn)
                      ) : (
                        <span className="text-[var(--doc-muted)]">{row.accountActivated ? 'Never' : 'Not accepted'}</span>
                      )}
                    </td>
                    <td className={`px-5 py-2.5 tabular-nums ${HIDDEN.days}`}>{row.daysPractisedLast30}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </AlphabetList>
      </div>
    </>
  );
}
