'use client';

import type { HospitalInsights, PatientSummary } from '@candela/shared';
import { UserPlus } from 'lucide-react';
import { useMemo } from 'react';
import { LoadedPart } from '@/components/super-admin/Loaded';
import { ActionPane, CareRow, NumberPane, OverviewCard, SparksPanel } from '@/components/super-admin/OverviewParts';
import { PATIENTS_DETAIL, PracticeChart } from '@/components/super-admin/PracticeChart';
import { useLoad } from '@/lib/use-load';
import { hospitalInsightsPath } from './AdminInsights';
import type { AdminDoctorSummary } from './admin-types';

export type DoctorFilter = 'all' | 'active' | 'suspended' | 'ended';
export type PatientFilter = 'all' | 'assigned' | 'unassigned';

interface AdminOverviewProps {
  doctors: AdminDoctorSummary[];
  patients: PatientSummary[];
  onOpenDoctors: (filter: DoctorFilter) => void;
  onOpenPatients: (filter: PatientFilter) => void;
  onAddDoctor: () => void;
}

/** The hospital in one panel, then what someone has to do. Everything else is in the menu. */
export function AdminOverview({ doctors, patients, onOpenDoctors, onOpenPatients, onAddDoctor }: AdminOverviewProps) {
  const insights = useLoad<HospitalInsights>(useMemo(hospitalInsightsPath, []), { keepPrevious: true });
  const active = doctors.filter((doctor) => doctor.organizationMembershipStatus === 'active').length;
  const suspended = new Set(doctors.filter((doctor) => doctor.organizationMembershipStatus === 'suspended').map(({ id }) => id));
  const statuses = insights.data?.statuses ?? [];

  const toDo = [
    {
      count: doctors.filter((doctor) => doctor.organizationMembershipNeedsReview).length,
      label: 'Doctors whose records need review',
      help: 'Contact Kandela, and we will correct them.',
      onOpen: () => onOpenDoctors('all'),
    },
    {
      count: patients.filter(({ doctorId }) => doctorId && suspended.has(doctorId)).length,
      label: 'Sparks of a suspended doctor',
      help: 'Nobody follows them now. Reactivate the doctor or move the Sparks.',
      onOpen: () => onOpenDoctors('suspended'),
    },
    {
      count: patients.filter(({ doctorId }) => !doctorId).length,
      label: 'Sparks without a doctor',
      help: 'Nobody can choose their games.',
      onOpen: () => onOpenPatients('unassigned'),
    },
    {
      count: (statuses[1] ?? 0) + (statuses[2] ?? 0),
      label: 'Sparks who stopped practising',
      help: 'No practice for a week or more.',
      href: '/admin?section=activity',
    },
    {
      count:
        doctors.filter((doctor) => doctor.invitationPending && doctor.organizationMembershipStatus === 'active').length +
        patients.filter(({ accountActivated }) => !accountActivated).length,
      label: 'Invitations not accepted',
      help: 'You can send them again.',
      href: '/admin?section=invitations',
    },
  ].filter(({ count }) => count > 0);

  return (
    <div className="grid items-start gap-3.5 lg:grid-cols-2 lg:gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
      <SparksPanel label="Your hospital now" total={patients.length} practised={insights.data?.practising.now ?? null} href="/admin?section=activity">
        <NumberPane href="/admin?section=doctors" value={active} label={active === 1 ? 'Doctor' : 'Doctors'} />
        <ActionPane icon={<UserPlus aria-hidden className="size-[18px] shrink-0" />} label="Add doctor" onClick={onAddDoctor} />
      </SparksPanel>
      <div className="min-w-0 space-y-3.5 lg:space-y-5">
        <OverviewCard title="Needs attention">
          {toDo.length > 0 ? (
            <ul className="divide-y divide-[var(--doc-border)]">
              {toDo.map((item) => (
                <li key={item.label}>
                  <CareRow {...item} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="pb-2 text-[14px] text-[var(--doc-muted)]">
              {doctors.length === 0 ? 'Add your first doctor to begin.' : 'Nothing is waiting for you.'}
            </p>
          )}
        </OverviewCard>
        {patients.length > 0 ? (
          <OverviewCard title="Practice in the last 30 days">
            <LoadedPart load={insights}>
              {({ days }) =>
                days.some((day) => day.sessions > 0) ? (
                  <PracticeChart low days={days} detail={PATIENTS_DETAIL} />
                ) : (
                  <p className="pb-2 text-[13px] text-[var(--doc-muted)]">No practice yet.</p>
                )
              }
            </LoadedPart>
          </OverviewCard>
        ) : null}
      </div>
    </div>
  );
}
