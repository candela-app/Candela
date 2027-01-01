'use client';

import type { OrganizationSummary, PlatformActivity, PlatformInsights, SuperAdminMetrics } from '@candela/shared';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { HospitalStatusBadge } from './HospitalsPanel';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { useLoad } from '@/lib/use-load';
import { activityPath } from './ActivityPanel';
import { CareList, insightsPath } from './InsightsPanel';
import { Loaded, LoadedPart } from './Loaded';
import { NumberPane, OverviewCard, SparksPanel } from './OverviewParts';
import { PATIENTS_DETAIL, PracticeChart, count } from './PracticeChart';
import { superAdminPath } from './sections';
import { ScreenHeading } from './SuperAdminUi';

const HOSPITALS_SHOWN = 5;

function Totals({ metrics, practised }: { metrics: SuperAdminMetrics; practised: number | null }) {
  const { totalOrganizations, totalPatients, trials } = metrics;
  return (
    <SparksPanel label="Kandela now" total={totalPatients} practised={practised} href={superAdminPath('activity')}>
      <NumberPane href={superAdminPath('hospitals')} value={totalOrganizations} label={totalOrganizations === 1 ? 'Hospital' : 'Hospitals'} />
      <NumberPane
        href={superAdminPath('subscriptions')}
        value={trials.active}
        label="On trial"
        note={trials.endingSoon > 0 ? `${trials.endingSoon} ending soon` : undefined}
      />
    </SparksPanel>
  );
}

/** Only hospitals where something is left to do. Nothing is shown when there are none. */
function HospitalsToFollowUp() {
  const { data } = useLoad<OrganizationSummary[]>('/api/super-admin/organizations', { keepPrevious: true });
  const waiting = data?.filter((org) => org.adminInvitationPending || org.pausedAt) ?? [];
  if (waiting.length === 0) return null;
  return (
    <OverviewCard
      title="Hospitals to follow up"
      total={waiting.length}
      link={waiting.length > HOSPITALS_SHOWN ? { label: 'See all', name: 'See all hospitals', href: superAdminPath('hospitals') } : undefined}
    >
      <ul className="divide-y divide-[var(--doc-border)]">
        {waiting.slice(0, HOSPITALS_SHOWN).map((org) => (
          <li key={org.id}>
            <Link href={`/super-admin/organizations/${org.id}`} className={`${styles.rowLink} flex min-h-[48px] items-center gap-3 py-2`}>
              <span className="min-w-0 flex-1 break-words text-[14px] font-medium leading-5">{org.name}</span>
              <HospitalStatusBadge hospital={org} />
              <ChevronRight aria-hidden className="-ml-1 size-[18px] shrink-0 text-[var(--doc-muted)]" />
            </Link>
          </li>
        ))}
      </ul>
    </OverviewCard>
  );
}

/** Who needs help now. Everything else is in the menu. */
export function SuperAdminOverview() {
  const activity = useLoad<PlatformActivity>(activityPath(), { keepPrevious: true });
  return (
    <>
      <ScreenHeading title="Overview" description="All of Kandela today, and who needs a call." />
      <div className="grid items-start gap-3.5 lg:grid-cols-2 xl:grid-cols-[400px_minmax(0,1fr)] lg:gap-5">
        <div className="min-w-0 space-y-3.5 lg:space-y-5">
          <Loaded<SuperAdminMetrics> path="/api/super-admin/metrics">
            {(metrics) => <Totals metrics={metrics} practised={activity.data?.groups.last7Days ?? null} />}
          </Loaded>
          <div className="max-lg:hidden">
            <HospitalsToFollowUp />
          </div>
        </div>
        <div className="min-w-0 space-y-3.5 lg:space-y-5">
          <Loaded<PlatformInsights> path={insightsPath()}>
            {({ care }) => (
              <OverviewCard
                title="Sparks to take care of"
                total={Object.values(care).reduce((sum, value) => sum + value, 0)}
                link={{ label: 'All Sparks', name: 'All Spark calls', href: superAdminPath('patients') }}
              >
                <CareList care={care} />
              </OverviewCard>
            )}
          </Loaded>
          <div className="lg:hidden">
            <HospitalsToFollowUp />
          </div>
          <OverviewCard title="Practice in the last 30 days">
            <LoadedPart load={activity}>
              {({ days }) =>
                days.some((day) => day.sessions > 0) ? (
                  <PracticeChart low days={days} detail={PATIENTS_DETAIL} />
                ) : (
                  <p className="pb-2 text-[13px] text-[var(--doc-muted)]">{count(0, 'session')} so far.</p>
                )
              }
            </LoadedPart>
          </OverviewCard>
        </div>
      </div>
    </>
  );
}
