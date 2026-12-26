'use client';

import { sortByName, type OrganizationSummary } from '@candela/shared';
import { ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatDate, initials } from '@/components/admin/admin-types';
import { Badge, EmptyCard, FilterTabs, PageHeading } from '@/components/admin/AdminUi';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { SearchInput } from '@/components/common/SearchInput';
import styles from '@/components/doctor/DoctorDashboard.module.css';

type StatusFilter = 'all' | 'active' | 'invited' | 'paused';

const statusOf = (org: OrganizationSummary) => (org.pausedAt ? 'paused' : org.adminInvitationPending ? 'invited' : 'active');

export function HospitalStatusBadge({
  hospital: { pausedAt, adminInvitationPending },
  showDate = false,
}: {
  hospital: Pick<OrganizationSummary, 'pausedAt' | 'adminInvitationPending'>;
  showDate?: boolean;
}) {
  if (!pausedAt) {
    return adminInvitationPending ? <Badge tone="primary">Invitation not accepted</Badge> : <Badge tone="success">Active</Badge>;
  }
  return <Badge tone="warning">{showDate ? `Paused since ${formatDate(pausedAt)}` : 'Paused'}</Badge>;
}

export function HospitalsPanel({ hospitals }: { hospitals: OrganizationSummary[] }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const query = search.trim().toLowerCase();
  const total = (value: StatusFilter) => hospitals.filter((org) => statusOf(org) === value).length;
  const shown = sortByName(hospitals).filter(
    (org) =>
      (status === 'all' || statusOf(org) === status) &&
      (!query || [org.name, org.code, org.adminEmail, org.adminName].some((text) => text?.toLowerCase().includes(query))),
  );

  return (
    <>
      <PageHeading
        title="Hospitals"
        description="Add a hospital, invite its administrator, or pause it."
        action={
          <Link href="/super-admin/add-organization" className={styles.primaryBtn}>
            <Plus className="size-4" />
            Add hospital
          </Link>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search name, code or admin"
          className="w-full sm:w-80"
          aria-label="Search hospitals"
        />
        <FilterTabs
          label="Filter hospitals by status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: 'All', count: hospitals.length },
            { value: 'active', label: 'Active', count: total('active') },
            { value: 'invited', label: 'Invited', count: total('invited') },
            { value: 'paused', label: 'Paused', count: total('paused') },
          ]}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyCard>
          {hospitals.length === 0 ? 'No hospitals yet. Add one to get started.' : 'No hospitals match your search or filter.'}
        </EmptyCard>
      ) : (
        <AlphabetList names={shown.map(({ name }) => name)}>
        <ul className={`${styles.card} divide-y divide-[var(--doc-border)] overflow-hidden`}>
          {shown.map((org) => (
            <li key={org.id} {...letterRow(org.name)}>
              <Link
                href={`/super-admin/organizations/${org.id}`}
                className="group flex items-center gap-3 px-4 py-4 transition-colors hover:bg-[var(--doc-surface-subtle)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--doc-primary)] sm:px-5"
              >
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[12px] font-semibold text-[var(--doc-primary)]"
                >
                  {initials(org.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-semibold group-hover:text-[var(--doc-primary)]">{org.name}</span>
                    <HospitalStatusBadge hospital={org} />
                  </span>
                  <span className="block truncate text-[12px] text-[var(--doc-muted)]">
                    {org.adminName ?? 'No admin'} · {org.adminEmail ?? org.contactEmail ?? 'No email'}
                  </span>
                </span>
                <span className="hidden shrink-0 text-right text-[12px] text-[var(--doc-muted)] sm:block">
                  <span className="block text-[13px] font-semibold tracking-wider text-[var(--doc-primary)]">{org.code}</span>
                  Joined {formatDate(org.createdAt)}
                </span>
                <ChevronRight className="size-4 shrink-0 text-[var(--doc-muted-soft)] group-hover:text-[var(--doc-primary)]" />
              </Link>
            </li>
          ))}
        </ul>
        </AlphabetList>
      )}
    </>
  );
}
