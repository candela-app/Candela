'use client';

import {
  auditActionLabel,
  TRIAL_ENDING_SOON_DAYS,
  type AuditLogPage,
  type OrganizationSummary,
  type PlatformActivity,
  type PlatformInsights,
  type SuperAdminMetrics,
} from '@candela/shared';
import { Building2, ChevronRight, Clock, CreditCard, Megaphone, Phone, Plus, Users } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { PageHeading } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { activityPath } from './ActivityPanel';
import { auditTarget, auditTime } from './AuditLogsPanel';
import { HospitalStatusBadge } from './HospitalsPanel';
import { CareList, insightsPath } from './InsightsPanel';
import { Loaded } from './Loaded';
import { PATIENTS_DETAIL, PracticeChart } from './PracticeChart';
import { StatCard } from './StatCard';
import { superAdminPath } from './sections';

const ROW =
  'group flex items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-[var(--doc-surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]';

function Card({ title, link, children }: { title: string; link?: { label: string; href: string }; children: ReactNode }) {
  return (
    <section className={`${styles.card} p-5 sm:p-6`}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--doc-border)] pb-4">
        <h2 className="text-[16px] font-semibold">{title}</h2>
        {link ? (
          <Link
            href={link.href}
            className="shrink-0 rounded-lg px-2.5 py-1 text-[13px] font-semibold text-[var(--doc-primary)] transition hover:bg-[var(--doc-primary-soft)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="py-8 text-center text-[13px] text-[var(--doc-muted)]">{children}</p>
);

const ACTIONS = [
  { label: 'Find patients to call', icon: Phone, href: superAdminPath('patients') },
  { label: 'Add hospital', icon: Plus, href: '/super-admin/add-organization' },
  { label: 'New announcement', icon: Megaphone, href: `${superAdminPath('announcements')}&new=1` },
];

export function SuperAdminOverview() {
  return (
    <>
      <PageHeading title="Overview" description="Kandela as a whole. Each hospital’s own work stays with the hospital." />
      <Loaded<SuperAdminMetrics> path="/api/super-admin/metrics">
        {({ totalOrganizations, totalPatients, trials }) => (
          <div className={styles.overviewMetricsGrid}>
            <StatCard label="Hospitals" value={totalOrganizations} icon={Building2} href={superAdminPath('hospitals')} />
            <StatCard label="Patients" value={totalPatients} icon={Users} href={superAdminPath('patients')} />
            <StatCard
              label="On trial"
              value={trials.active}
              note={`${trials.endingSoon} end within ${TRIAL_ENDING_SOON_DAYS} days`}
              icon={Clock}
              href={superAdminPath('subscriptions')}
            />
            <StatCard
              label="Paid patients"
              value="–"
              note="Payments are not set up yet"
              icon={CreditCard}
              href={superAdminPath('subscriptions')}
            />
          </div>
        )}
      </Loaded>

      <div className={styles.overviewSplitGrid}>
        <Card title="Practice sessions, last 30 days" link={{ label: 'Details', href: superAdminPath('activity') }}>
          <Loaded<PlatformActivity> path={activityPath()}>{({ days }) => <PracticeChart days={days} detail={PATIENTS_DETAIL} />}</Loaded>
        </Card>
        <Card title="Quick actions">
          <div className="mt-4 space-y-2.5">
            {ACTIONS.map(({ label, icon: Icon, href }) => (
              <Link
                key={label}
                href={href}
                className="group flex w-full items-center gap-3 rounded-xl border border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] px-3.5 py-3 transition hover:border-[var(--doc-primary-border)] hover:bg-[var(--doc-primary-soft)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white text-[var(--doc-primary)]">
                  <Icon className="size-4" />
                </span>
                <span className="flex-1 text-[13px] font-semibold">{label}</span>
                <ChevronRight className="size-4 shrink-0 text-[var(--doc-muted-soft)] group-hover:text-[var(--doc-primary)]" />
              </Link>
            ))}
          </div>
        </Card>
      </div>

      <Card title="Patients to take care of" link={{ label: 'All insights', href: superAdminPath('insights') }}>
        <Loaded<PlatformInsights> path={insightsPath()}>{({ care }) => <CareList care={care} hideEmpty />}</Loaded>
      </Card>

      <div className={styles.overviewSplitGrid}>
        <Card title="Recent admin actions" link={{ label: 'View all', href: superAdminPath('audit') }}>
          <Loaded<AuditLogPage> path="/api/super-admin/audit-logs">
            {({ entries }) =>
              entries.length === 0 ? (
                <Empty>Nothing recorded yet.</Empty>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--doc-border)] text-[13px]">
                  {entries.slice(0, 5).map((entry) => (
                    <li key={entry.id} className="flex flex-wrap justify-between gap-x-4 px-2 py-3">
                      <span className="min-w-0 break-words">
                        <span className="font-semibold">{auditActionLabel(entry.action)}</span>
                        {auditTarget(entry) ? <span className="text-[var(--doc-muted)]"> · {auditTarget(entry)}</span> : null}
                        {entry.outcome === 'failure' ? <span className="text-[var(--doc-error-text)]"> · Failed</span> : null}
                      </span>
                      <span className="text-[12px] text-[var(--doc-muted)]">
                        {entry.actorName ?? 'Deleted account'}, {auditTime(entry.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        </Card>
        <Card title="Hospitals to follow up">
          <Loaded<OrganizationSummary[]> path="/api/super-admin/organizations">
            {(hospitals) => {
              const waiting = hospitals.filter((org) => org.adminInvitationPending || org.pausedAt);
              if (waiting.length === 0) return <Empty>Every hospital is set up and active.</Empty>;
              return (
                <ul className="mt-2 divide-y divide-[var(--doc-border)]">
                  {waiting.slice(0, 5).map((org) => (
                    <li key={org.id}>
                      <Link href={`/super-admin/organizations/${org.id}`} className={ROW}>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{org.name}</span>
                        <HospitalStatusBadge hospital={org} />
                      </Link>
                    </li>
                  ))}
                </ul>
              );
            }}
          </Loaded>
        </Card>
      </div>
    </>
  );
}
