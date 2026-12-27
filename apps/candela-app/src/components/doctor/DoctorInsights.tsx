'use client';

import { REVIEW_REASONS, resolvedTimeZone, type DoctorInsights as DoctorInsightsData } from '@candela/shared';
import { Activity, HeartHandshake, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { EmptyCard, PageHeading } from '@/components/admin/AdminUi';
import { BarChart, GapChart, GOLD, NAVY } from '@/components/super-admin/Charts';
import {
  GameCards,
  InsightCard,
  PracticeTimesCard,
  WeeksChart,
  comparedWithBefore,
} from '@/components/super-admin/InsightCards';
import { Loaded } from '@/components/super-admin/Loaded';
import { PATIENTS_DETAIL, PracticeChart, PracticeTable } from '@/components/super-admin/PracticeChart';
import { StatCard } from '@/components/super-admin/StatCard';
import { patientPath, patientsToReview } from './CaseloadUi';
import { PracticeNow } from './DoctorCaseloadAnalytics';
import styles from './DoctorDashboard.module.css';
import { doctorPath } from './sections';

const CHANGES_SHOWN = 8;

export const insightsPath = () => `/api/doctors/me/insights?timeZone=${encodeURIComponent(resolvedTimeZone())}`;

export function DoctorInsights() {
  const path = useMemo(insightsPath, []);
  return (
    <>
      <PageHeading title="Insights" description="All your Sparks at a glance. Results are on each Spark’s page." />
      <Loaded<DoctorInsightsData> path={path}>
        {(data) => (data.patients.length === 0 ? <EmptyCard>Graphs appear here once you have Sparks.</EmptyCard> : <Insights data={data} />)}
      </Loaded>
    </>
  );
}

function Insights({ data }: { data: DoctorInsightsData }) {
  const { patients } = data;
  const review = patientsToReview(patients);
  const change = (patient: (typeof patients)[number]) => patient.sessionsLast7Days - patient.sessionsPrevious7Days;
  const changed = patients
    .filter((patient) => change(patient) !== 0)
    .sort((a, b) => Math.abs(change(b)) - Math.abs(change(a)) || a.name.localeCompare(b.name));
  const waiting = patients.filter((patient) => !patient.accountActivated).length;

  return (
    <>
      <div className={styles.overviewMetricsGrid}>
        <StatCard label="Sessions this week" value={data.sessions.now} note={comparedWithBefore(data.sessions)} icon={Activity} />
        <StatCard label="Sparks practising this week" value={data.practising.now} note={comparedWithBefore(data.practising)} icon={Users} />
        <StatCard label="Sparks to review" value={review.length} note="See the reasons below" icon={HeartHandshake} href={doctorPath('review')} />
        <StatCard label="Invitations not accepted" value={waiting} note={`Of ${patients.length} Sparks`} icon={UserPlus} href={doctorPath('invitations')} />
      </div>

      <InsightCard title="Practice each day" description="Sessions in the last 30 days">
        <PracticeChart days={data.days} detail={PATIENTS_DETAIL} />
        <PracticeTable days={data.days} detail={PATIENTS_DETAIL} />
      </InsightCard>

      <PracticeNow patients={patients} />

      <div className="grid gap-5 lg:grid-cols-2">
        <InsightCard
          title="Why Sparks need a look"
          description="Each Spark is counted once, under the most urgent reason."
          action={
            <Link href={doctorPath('review')} className="shrink-0 text-[13px] font-semibold text-[var(--doc-primary)] hover:underline">
              See names
            </Link>
          }
        >
          <BarChart
            series={[{ label: 'Sparks', color: NAVY }]}
            rows={REVIEW_REASONS.map(({ value, label, help }) => ({
              id: value,
              label,
              values: [review.filter((item) => item.reason === value).length],
              note: help,
              href: doctorPath('review'),
            }))}
            empty="No Spark needs a look right now."
          />
        </InsightCard>
        <InsightCard
          title="Biggest changes this week"
          description={`Sessions in the last 7 days, next to the 7 days before${
            changed.length > CHANGES_SHOWN ? `. Top ${CHANGES_SHOWN} of ${changed.length} Sparks.` : '.'
          }`}
        >
          <GapChart
            series={[
              { label: 'Week before', color: GOLD },
              { label: 'This week', color: NAVY },
            ]}
            rows={changed.slice(0, CHANGES_SHOWN).map((patient) => ({
              id: patient.id,
              label: patient.name,
              values: [patient.sessionsPrevious7Days, patient.sessionsLast7Days],
              href: patientPath(patient.id, 'sessions'),
            }))}
            empty="Nobody practised more or less than the week before."
          />
        </InsightCard>
        <GameCards games={data.games} />
      </div>

      <InsightCard title="Sparks practising each week" description="Sparks who finished at least one game. The last week is not over yet.">
        <WeeksChart weeks={data.weeks} count="practised" empty="Nobody practised in the last 8 weeks." />
      </InsightCard>
      <PracticeTimesCard times={data} description="Sessions in the last 30 days, by your local time" />
    </>
  );
}
