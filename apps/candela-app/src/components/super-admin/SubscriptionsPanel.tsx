'use client';

import {
  TRIAL_ENDING_SOON_DAYS,
  sortByName,
  trialFilterMatches,
  type PatientTrialRow,
  type SuperAdminMetrics,
  type TrialFilter,
} from '@candela/shared';
import { useState } from 'react';
import { formatDate } from '@/components/admin/admin-types';
import { EmptyCard, FilterTabs, TABLE_HEAD } from '@/components/admin/AdminUi';
import { AnswerCard } from '@/components/common/AnswerCard';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import { SearchInput } from '@/components/common/SearchInput';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api, withEmergencyReason } from '@/lib/api';
import { useStaffAccess } from '@/lib/use-staff-access';
import { GOLD, NEUTRAL, RingChart, STEPS } from './Charts';
import { Loaded } from './Loaded';
import { OpenList } from './OpenList';
import { ScreenHeading } from './SuperAdminUi';

const FILTERS: Array<{ value: TrialFilter; label: string }> = [
  { value: 'ending_soon', label: 'Ending soon' },
  { value: 'active', label: 'On trial' },
  { value: 'ended', label: 'Ended' },
];

const isAfterTrial = (row: PatientTrialRow) =>
  row.lastPracticeAt !== null && Date.parse(row.lastPracticeAt) > Date.parse(row.endsAt);

function TrialList({ trials }: { trials: PatientTrialRow[] }) {
  const [filter, setFilter] = useState<TrialFilter>('active');
  const [search, setSearch] = useState('');
  const { showContact } = useStaffAccess();
  // Who ends next matters most there. Otherwise by name, and on a computer the headings sort.
  const byName = filter !== 'ending_soon';
  const query = search.trim().toLowerCase();
  const inFilter = (value: TrialFilter) => trials.filter((row) => trialFilterMatches(row, value));
  const matching = inFilter(filter).filter((row) => !query || `${row.name} ${row.email ?? ''}`.toLowerCase().includes(query));
  const shown = byName ? sortByName(matching) : matching.slice().sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt));
  const endLabel = filter === 'ended' ? 'Ended' : 'Ends';
  const table = useTable<PatientTrialRow>(
    shown,
    [
      { key: 'name', label: 'Spark', value: (row) => row.name },
      { key: 'ends', label: endLabel, kind: 'date', value: (row) => formatDate(row.endsAt), sort: (row) => Date.parse(row.endsAt) },
      {
        key: 'practice',
        label: 'Last practice',
        kind: 'date',
        value: (row) => (row.lastPracticeAt ? formatDate(row.lastPracticeAt) : 'Never'),
        sort: (row) => (row.lastPracticeAt ? Date.parse(row.lastPracticeAt) : null),
      },
    ],
    filter,
  );
  const lettersOn = table.sort ? table.sort.key === 'name' : byName;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={showContact ? 'Search name or email' : 'Search name'}
          className="w-full sm:w-80"
          aria-label="Search trials"
        />
        <FilterTabs
          label="Filter trials"
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((item) => ({ ...item, count: inFilter(item.value).length }))}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyCard>No trials match these choices.</EmptyCard>
      ) : (
        <div>
          <FilterNote table={table} />
          <AlphabetList names={table.rows.map(({ name }) => name)} enabled={lettersOn}>
            <div className={`${styles.card} overflow-hidden`}>
              <table className="w-full text-left text-[13px]">
                <thead className={`${TABLE_HEAD} max-sm:hidden`}>
                  <tr>
                    {table.columns.map(({ key }) => (
                      <ColumnHead key={key} table={table} column={key} className="px-5 py-3 font-semibold" />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--doc-border)]">
                  <NoRows table={table} />
                  {table.rows.map((row) => (
                    <tr key={row.id} {...letterRow(row.name)}>
                      <td className="px-4 py-2.5 sm:px-5">
                        <p className="break-words text-[14px] font-semibold leading-5">{row.name}</p>
                        <p className="mt-0.5 text-[12px] leading-4 text-[var(--doc-muted)] sm:hidden">
                          {isAfterTrial(row)
                            ? 'Still practises after the trial'
                            : row.lastPracticeAt
                              ? `Last practice ${formatDate(row.lastPracticeAt)}`
                              : 'Never practised'}
                        </p>
                        {row.email ? <p className="break-all text-[12px] text-[var(--doc-muted)] max-sm:hidden">{row.email}</p> : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 align-top leading-5 max-sm:text-right sm:px-5">
                        <span className="text-[var(--doc-muted)] sm:hidden">{endLabel} </span>
                        {formatDate(row.endsAt)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 align-top leading-5 max-sm:hidden">
                        {row.lastPracticeAt ? formatDate(row.lastPracticeAt) : <span className="text-[var(--doc-muted)]">Never</span>}
                        {isAfterTrial(row) ? (
                          <span className="block text-[12px] text-[var(--doc-success-text)]">After the trial ended</span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AlphabetList>
        </div>
      )}
    </>
  );
}

function trialsAnswer({ active, endingSoon }: SuperAdminMetrics['trials']): string {
  if (active === 0) return 'Nobody is on a trial now';
  const end = endingSoon === 0 ? 'none ends' : endingSoon === 1 ? '1 ends' : `${endingSoon} end`;
  return `${active} on trial, ${end} within ${TRIAL_ENDING_SOON_DAYS} days`;
}

export function SubscriptionsPanel() {
  const [trials, setTrials] = useState<PatientTrialRow[] | null>(null);
  return (
    <>
      <ScreenHeading title="Subscriptions" description="Free trials now, and paid plans once payments are set up." />
      <Loaded<SuperAdminMetrics> path="/api/super-admin/metrics">
        {({ trials: totals }) => (
          <AnswerCard topic="Free trials" answer={trialsAnswer(totals)}>
            <RingChart
              unit="Sparks"
              parts={[
                { label: `More than ${TRIAL_ENDING_SOON_DAYS} days left`, value: totals.active - totals.endingSoon, color: STEPS[0] },
                { label: `Ends within ${TRIAL_ENDING_SOON_DAYS} days`, value: totals.endingSoon, color: GOLD },
                { label: 'Trial ended', value: totals.ended, color: STEPS[2] },
                { label: 'Not started yet', value: totals.notStarted, color: NEUTRAL },
              ]}
              empty="No trials yet."
            />
            <p className="mt-4 border-t border-[var(--doc-border)] pt-3 text-pretty text-[13px] text-[var(--doc-muted)]">
              {totals.practisedAfterEnd > 0 ? (
                <>
                  <span className="font-semibold text-[var(--doc-text)]">{totals.practisedAfterEnd}</span> still practised after
                  their trial ended.{' '}
                </>
              ) : null}
              Nobody is blocked or charged, because payments are not set up yet.
            </p>
          </AnswerCard>
        )}
      </Loaded>
      {trials ? (
        <TrialList trials={trials} />
      ) : (
        <OpenList
          title="Why do you need the trial list?"
          description="It shows names and email addresses, so each opening is recorded with your reason."
          reasons={['Checking trials', 'Support request']}
          action="Show trials"
          onSubmit={async (reason) =>
            setTrials(await api<PatientTrialRow[]>('/api/super-admin/trials', withEmergencyReason(reason)))
          }
        />
      )}
    </>
  );
}
