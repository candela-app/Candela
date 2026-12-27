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
import { EmptyCard, FIELD, FilterTabs, PageHeading, TABLE_HEAD } from '@/components/admin/AdminUi';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import { SearchInput } from '@/components/common/SearchInput';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api, withEmergencyReason } from '@/lib/api';
import { GOLD, NEUTRAL, RingChart, STEPS } from './Charts';
import { Loaded } from './Loaded';
import { ReasonForm } from './ReasonForm';
import { StatCard } from './StatCard';

const FILTERS: Array<{ value: TrialFilter; label: string }> = [
  { value: 'ending_soon', label: 'Ending soon' },
  { value: 'active', label: 'On trial' },
  { value: 'ended', label: 'Ended' },
];

type Order = 'name' | 'date';

function TrialList({ trials }: { trials: PatientTrialRow[] }) {
  const [filter, setFilter] = useState<TrialFilter>('active');
  const [search, setSearch] = useState('');
  const [order, setOrder] = useState<Order>('name');
  const byName = order === 'name';
  const query = search.trim().toLowerCase();
  const inFilter = (value: TrialFilter) => trials.filter((row) => trialFilterMatches(row, value));
  const matching = inFilter(filter).filter((row) => !query || `${row.name} ${row.email}`.toLowerCase().includes(query));
  // The server sends the latest end first. For running trials the next to end matters most.
  const shown = byName ? sortByName(matching) : filter === 'ended' ? matching : matching.slice().reverse();
  const table = useTable<PatientTrialRow>(
    shown,
    [
      { key: 'name', label: 'Spark', value: (row) => row.name },
      { key: 'started', label: 'Started', kind: 'date', value: (row) => formatDate(row.startedAt), sort: (row) => Date.parse(row.startedAt) },
      {
        key: 'ends',
        label: filter === 'ended' ? 'Ended' : 'Ends',
        kind: 'date',
        value: (row) => formatDate(row.endsAt),
        sort: (row) => Date.parse(row.endsAt),
      },
      {
        key: 'practice',
        label: 'Last practice',
        kind: 'date',
        value: (row) => (row.lastPracticeAt ? formatDate(row.lastPracticeAt) : 'Never'),
        sort: (row) => (row.lastPracticeAt ? Date.parse(row.lastPracticeAt) : null),
      },
    ],
    order,
  );
  const lettersOn = table.sort ? table.sort.key === 'name' : byName;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search name or email"
          className="w-full sm:w-80"
          aria-label="Search trials"
        />
        <select aria-label="Order" value={order} onChange={(event) => setOrder(event.target.value as Order)} className={FIELD}>
          <option value="name">Name, A to Z</option>
          <option value="date">Trial end date</option>
        </select>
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
        <>
        <FilterNote table={table} />
        <AlphabetList names={table.rows.map(({ name }) => name)} enabled={lettersOn}>
        <div className={`${styles.card} overflow-x-auto`}>
          <table className={`w-full sm:min-w-[640px] text-left text-[13px] ${styles.phoneRows} ${styles.phoneFilters}`}>
            <thead className={TABLE_HEAD}>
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
                  <td className="px-5 py-3.5">
                    <p className="font-semibold">{row.name}</p>
                    <p className="break-all text-[12px] text-[var(--doc-muted)]">{row.email}</p>
                  </td>
                  <td data-label="Started" className="whitespace-nowrap px-5 py-3.5">{formatDate(row.startedAt)}</td>
                  <td data-label={filter === 'ended' ? 'Ended' : 'Ends'} className="whitespace-nowrap px-5 py-3.5">{formatDate(row.endsAt)}</td>
                  <td data-label="Last practice" className="whitespace-nowrap px-5 py-3.5">
                    {row.lastPracticeAt ? formatDate(row.lastPracticeAt) : <span className="text-[var(--doc-muted)]">Never</span>}
                    {row.lastPracticeAt && Date.parse(row.lastPracticeAt) > Date.parse(row.endsAt) ? (
                      <span className="block text-[12px] text-[var(--doc-success-text)]">After the trial ended</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </AlphabetList>
        </>
      )}
    </>
  );
}

export function SubscriptionsPanel() {
  const [trials, setTrials] = useState<PatientTrialRow[] | null>(null);
  return (
    <>
      <PageHeading title="Subscriptions" description="Free trials now, and paid plans once payments are set up." />
      <Loaded<SuperAdminMetrics> path="/api/super-admin/metrics">
        {({ trials: totals }) => (
          <>
            <div className={styles.overviewMetricsGrid}>
              <StatCard label="On trial" value={totals.active} note={`${totals.endingSoon} end within ${TRIAL_ENDING_SOON_DAYS} days`} />
              <StatCard label="Trial ended" value={totals.ended} note={`${totals.practisedAfterEnd} practised after it ended`} />
              <StatCard label="Trial not started" value={totals.notStarted} note="It starts when they first sign in" />
              <StatCard label="Paid Sparks" value="–" note="Payments are not set up yet" />
            </div>
            <section className={`${styles.card} p-4 sm:p-6`}>
              <h2 className="text-[16px] font-semibold">Free trials now</h2>
              <RingChart
                unit="Sparks"
                parts={[
                  { label: `On trial, more than ${TRIAL_ENDING_SOON_DAYS} days left`, value: totals.active - totals.endingSoon, color: STEPS[0] },
                  { label: `Ends within ${TRIAL_ENDING_SOON_DAYS} days`, value: totals.endingSoon, color: GOLD },
                  { label: 'Trial ended', value: totals.ended, color: STEPS[2] },
                  { label: 'Not started', value: totals.notStarted, color: NEUTRAL },
                ]}
                empty="No trials yet."
              />
            </section>
          </>
        )}
      </Loaded>
      <p className="rounded-xl border border-[var(--doc-primary-border)] bg-[var(--doc-primary-soft)] px-4 py-3 text-[13px] leading-[21px]">
        Nothing is blocked and nobody is charged when a trial ends. Paid plans, renewals and failed payments will appear here
        after you choose the plans and prices.
      </p>
      {trials ? (
        <TrialList trials={trials} />
      ) : (
        <ReasonForm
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
