'use client';

import type { DoctorOrganizationMembershipView } from '@candela/shared';
import { Badge, EmptyCard, FIELD, PageHeading } from '@/components/admin/AdminUi';
import { Loaded } from '@/components/super-admin/Loaded';
import { shortDate } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';

const STATUS = {
  active: <Badge tone="success">Active</Badge>,
  suspended: <Badge tone="warning">Paused by the hospital</Badge>,
  ended: <Badge tone="neutral">Ended</Badge>,
};

export function DoctorClinics({
  selectedId,
  onSelect,
}: {
  /** The clinic new patients are added to. */
  selectedId: string;
  onSelect: (organizationId: string) => void;
}) {
  return (
    <>
      <PageHeading title="My clinics" description="The hospitals and clinics you work with on Kandela." />
      <Loaded<DoctorOrganizationMembershipView[]> path="/api/me/organizations">
        {(clinics) => {
          const active = clinics.filter((clinic) => clinic.membershipStatus === 'active');
          if (clinics.length === 0) {
            return <EmptyCard>You are not part of a clinic yet. A hospital can invite you with your DocID.</EmptyCard>;
          }
          return (
            <>
              {active.length > 1 ? (
                <label className={`${styles.card} flex flex-wrap items-center justify-between gap-3 p-5 text-[13px]`}>
                  <span>
                    <span className="block text-[14px] font-semibold">Clinic for new patients</span>
                    <span className="text-[var(--doc-muted)]">Used first when you invite a patient. Remembered on this device.</span>
                  </span>
                  <select value={selectedId} onChange={(event) => onSelect(event.target.value)} className={`${FIELD} max-w-full`}>
                    {active.map((clinic) => (
                      <option key={clinic.organizationId} value={clinic.organizationId}>
                        {clinic.organizationName}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <ul className="grid gap-4 md:grid-cols-2">
                {clinics.map((clinic) => (
                  <li key={clinic.id} className={`${styles.card} p-5`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[15px] font-semibold">{clinic.organizationName}</h2>
                      {STATUS[clinic.membershipStatus]}
                      {clinic.isPrimary && active.length > 1 ? <Badge tone="primary">Main clinic</Badge> : null}
                    </div>
                    <p className="mt-2 text-[13px] text-[var(--doc-muted)]">
                      Code {clinic.organizationCode} · joined {shortDate(clinic.joinedAt)}
                      {clinic.endedAt ? ` · ended ${shortDate(clinic.endedAt)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Loaded>
    </>
  );
}
