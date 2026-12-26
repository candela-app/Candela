'use client';

import { CARE_REASONS, type PlatformInsights } from '@candela/shared';
import { Activity, ChevronRight, HeartHandshake, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { PageHeading } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { BarChart, ColumnChart, GOLD, NAVY, NEUTRAL } from './Charts';
import { GameCards, InsightCard, PracticeTimesCard, comparedWithBefore, weekLabels } from './InsightCards';
import { Loaded } from './Loaded';
import { StatCard } from './StatCard';
import { superAdminPath } from './sections';

export const insightsPath = () =>
  `/api/super-admin/insights?timeZone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;

/** Each number opens the call list with the same patients. */
export function CareList({ care, hideEmpty = false }: { care: PlatformInsights['care']; hideEmpty?: boolean }) {
  const shown = CARE_REASONS.filter(({ value }) => !hideEmpty || care[value] > 0);
  if (shown.length === 0) {
    return <p className="py-8 text-center text-[13px] text-[var(--doc-muted)]">No patients need attention right now.</p>;
  }
  return (
    <ul className="mt-3 divide-y divide-[var(--doc-border)]">
      {shown.map(({ value, label, help }) => (
        <li key={value}>
          <Link
            href={`${superAdminPath('patients')}&care=${value}`}
            className="group flex items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-[var(--doc-surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
          >
            <span
              className={`flex h-9 min-w-9 shrink-0 items-center justify-center rounded-[10px] px-1.5 text-[15px] font-semibold tabular-nums ${
                care[value] > 0
                  ? 'bg-[var(--doc-warning-bg)] text-[var(--doc-warning-text)]'
                  : 'bg-[var(--doc-surface-hover)] text-[var(--doc-muted)]'
              }`}
            >
              {care[value]}
            </span>
            <span className="min-w-0 flex-1 text-[13px]">
              <span className="block font-semibold">{label}</span>
              <span className="block text-[12px] text-[var(--doc-muted)]">{help}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-[var(--doc-muted-soft)] group-hover:text-[var(--doc-primary)]" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Insights({ data }: { data: PlatformInsights }) {
  const { places, otherPlaces, placeNotGiven } = data;
  const needCare = Object.values(data.care).reduce((sum, value) => sum + value, 0);

  return (
    <>
      <div className={styles.overviewMetricsGrid}>
        <StatCard label="Sessions this week" value={data.sessions.now} note={comparedWithBefore(data.sessions)} icon={Activity} />
        <StatCard label="Patients practising this week" value={data.patients.now} note={comparedWithBefore(data.patients)} icon={Users} />
        <StatCard label="New patients this week" value={data.newPatients.now} note={comparedWithBefore(data.newPatients)} icon={UserPlus} />
        <StatCard label="Need attention" value={needCare} note="See who below" icon={HeartHandshake} />
      </div>

      <InsightCard
        title="Who to take care of"
        description="Each patient is counted once, under the most urgent reason. Open one to see names and phone numbers."
      >
        <CareList care={data.care} />
      </InsightCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <GameCards games={data.games} />
        <InsightCard title="Where patients live" description="City from the patient’s profile, and how many practised in the last 30 days">
          <BarChart
            series={[
              { label: 'Practised', color: NAVY },
              { label: 'Did not practise', color: NEUTRAL },
            ]}
            rows={places.map((place) => ({
              id: place.name,
              label: place.name,
              values: [place.practising, place.patients - place.practising],
            }))}
            empty="No patient has given a city yet."
          />
          {otherPlaces + placeNotGiven > 0 ? (
            <p className="mt-4 border-t border-[var(--doc-border)] pt-3 text-[12px] text-[var(--doc-muted)]">
              {[otherPlaces ? `Other cities: ${otherPlaces}` : '', placeNotGiven ? `City not given: ${placeNotGiven}` : '']
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : null}
        </InsightCard>
        <InsightCard title="Age of patients" description="From the date of birth in their profile">
          <ColumnChart
            series={[{ label: 'Patients', color: NAVY }]}
            columns={data.ages.map((age) => ({ id: age.label, label: age.label, short: age.label, values: [age.patients] }))}
          />
        </InsightCard>
      </div>
      <InsightCard title="New patients each week" description="By the day they first opened their account">
        <ColumnChart
          series={[
            { label: 'Invited', color: NAVY },
            { label: 'Joined directly', color: GOLD },
          ]}
          columns={data.joined.map((week) => ({
            ...weekLabels(week.weekStart),
            values: [week.hospital, week.direct],
          }))}
          empty="No patients joined in the last 8 weeks."
        />
      </InsightCard>
      <PracticeTimesCard times={data} description="Sessions in the last 30 days. Useful for choosing when to call." />
    </>
  );
}

export function InsightsPanel() {
  return (
    <>
      <PageHeading title="Insights" description="What works, where patients are, and who may stop. Totals for all of Kandela." />
      <Loaded<PlatformInsights> path={insightsPath()}>{(data) => <Insights data={data} />}</Loaded>
    </>
  );
}
