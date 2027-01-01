'use client';

import { sortByName, type OrganizationSummary } from '@candela/shared';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, EmptyCard, FilterTabs } from '@/components/admin/AdminUi';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { SearchToggle } from '@/components/common/SearchToggle';
import { Initials, Row, ScreenHeading } from './SuperAdminUi';
import { useStaffAccess } from '@/lib/use-staff-access';
import styles from '@/components/doctor/DoctorDashboard.module.css';

type StatusFilter = 'all' | 'active' | 'invited' | 'paused';

const statusOf = (org: OrganizationSummary) => (org.pausedAt ? 'paused' : org.adminInvitationPending ? 'invited' : 'active');

export function HospitalStatusBadge({ hospital }: { hospital: OrganizationSummary }) {
  const status = statusOf(hospital);
  if (status === 'paused') return <Badge tone="warning">Paused</Badge>;
  return status === 'invited' ? <Badge tone="primary">Invited</Badge> : <Badge tone="success">Active</Badge>;
}

export function HospitalsPanel({ hospitals }: { hospitals: OrganizationSummary[] }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const canManage = useStaffAccess().can('hospitals', 'manage');
  const query = search.trim().toLowerCase();
  const total = (value: StatusFilter) => hospitals.filter((org) => statusOf(org) === value).length;
  const shown = sortByName(hospitals).filter(
    (org) =>
      (status === 'all' || statusOf(org) === status) &&
      (!query || [org.name, org.code, org.adminEmail, org.adminName].some((text) => text?.toLowerCase().includes(query))),
  );

  return (
    <>
      <ScreenHeading
        title="Hospitals"
        description={canManage ? 'Add a hospital, invite its administrator, or pause it.' : 'Every hospital and its administrator.'}
        action={
          <div className="flex items-center gap-2">
            <SearchToggle value={search} onChange={setSearch} label="Search hospitals" placeholder="Name, code or admin" />
            {canManage ? (
            <Link href="/super-admin/add-organization" aria-label="Add hospital" className={styles.primaryBtn}>
              <Plus className="size-4" />
              Add<span className="max-sm:hidden"> hospital</span>
            </Link>
          ) : null}
          </div>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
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
              <Row
                href={`/super-admin/organizations/${org.id}`}
                title={org.name}
                line={org.adminName ?? 'No administrator yet'}
                lead={<Initials name={org.name} />}
                // Active is normal, so only the others are marked.
                end={
                  <>
                    <span className="text-[12px] tracking-wider text-[var(--doc-muted)] max-sm:hidden">{org.code}</span>
                    {statusOf(org) === 'active' ? null : <HospitalStatusBadge hospital={org} />}
                  </>
                }
              />
            </li>
          ))}
        </ul>
        </AlphabetList>
      )}
    </>
  );
}
