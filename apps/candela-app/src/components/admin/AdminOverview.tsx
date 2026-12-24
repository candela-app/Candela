'use client';

import { ArrowLeftRight, ChevronRight, PauseCircle, Stethoscope, UserPlus, UserX, Users } from 'lucide-react';
import type { PatientSummary } from '@candela/shared';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { doctorDisplayName, initials, type AdminDoctorSummary } from './admin-types';

export type DoctorFilter = 'all' | 'active' | 'suspended' | 'ended';
export type PatientFilter = 'all' | 'assigned' | 'unassigned';

interface AdminOverviewProps {
  doctors: AdminDoctorSummary[];
  patients: PatientSummary[];
  patientCounts: Map<string, number>;
  isSuperAdmin: boolean;
  onOpenDoctors: (filter: DoctorFilter) => void;
  onOpenPatients: (filter: PatientFilter) => void;
  onOpenTransfers: () => void;
  onOpenDoctor: (doctorId: string) => void;
  onAddDoctor: () => void;
}

export function AdminOverview({
  doctors,
  patients,
  patientCounts,
  isSuperAdmin,
  onOpenDoctors,
  onOpenPatients,
  onOpenTransfers,
  onOpenDoctor,
  onAddDoctor,
}: AdminOverviewProps) {
  const active = doctors.filter((d) => d.organizationMembershipStatus === 'active').length;
  const suspended = doctors.filter((d) => d.organizationMembershipStatus === 'suspended').length;
  const unassigned = patients.filter((p) => !p.doctorId).length;
  const busiest = doctors
    .filter((d) => d.organizationMembershipStatus !== 'ended')
    .sort((a, b) => (patientCounts.get(b.id) ?? 0) - (patientCounts.get(a.id) ?? 0))
    .slice(0, 5);

  const metrics = [
    isSuperAdmin
      ? { label: 'Doctors', value: doctors.length, icon: Stethoscope, onClick: () => onOpenDoctors('all') }
      : { label: 'Active doctors', value: active, icon: Stethoscope, onClick: () => onOpenDoctors('active') },
    { label: 'Patients', value: patients.length, icon: Users, onClick: () => onOpenPatients('all') },
    { label: 'Patients without a doctor', value: unassigned, icon: UserX, onClick: () => onOpenPatients('unassigned') },
    ...(isSuperAdmin
      ? []
      : [
          {
            label: 'Suspended doctors',
            value: suspended,
            icon: PauseCircle,
            onClick: () => onOpenDoctors('suspended'),
          },
        ]),
  ];

  const actions = [
    { label: 'Add doctor', icon: UserPlus, onClick: onAddDoctor },
    { label: 'Request a DocID transfer', icon: ArrowLeftRight, onClick: onOpenTransfers },
    { label: 'View all patients', icon: Users, onClick: () => onOpenPatients('all') },
  ];

  return (
    <>
      <div className={styles.overviewMetricsGrid}>
        {metrics.map(({ label, value, icon: Icon, onClick }) => (
          <button key={label} type="button" onClick={onClick} className={styles.metricCard}>
            <span className="flex items-start justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--doc-muted)]">{label}</span>
              <Icon className="size-[18px] shrink-0 text-[var(--doc-primary)]" strokeWidth={1.9} />
            </span>
            <span className="mt-2 block text-[28px] font-semibold leading-tight tabular-nums">{value}</span>
          </button>
        ))}
      </div>

      <div className={styles.overviewSplitGrid}>
        <section className={`${styles.card} p-5 sm:p-6`}>
          <div className="flex items-center justify-between gap-2 border-b border-[var(--doc-border)] pb-4">
            <h2 className="text-[16px] font-semibold">Doctors by patient count</h2>
            <button
              type="button"
              onClick={() => onOpenDoctors('all')}
              className="cursor-pointer rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-[var(--doc-primary)] transition hover:bg-[var(--doc-primary-soft)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
            >
              View all
            </button>
          </div>
          {busiest.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-[var(--doc-muted)]">
              No doctors yet. Add one to get started.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--doc-border)]">
              {busiest.map((doctor) => {
                const count = patientCounts.get(doctor.id) ?? 0;
                return (
                  <li key={doctor.id}>
                    <button
                      type="button"
                      onClick={() => onOpenDoctor(doctor.id)}
                      className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-[var(--doc-surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden
                          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[12px] font-semibold text-[var(--doc-primary)]"
                        >
                          {initials(doctor.name)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-semibold">
                            {doctorDisplayName(doctor.name)}
                          </span>
                          <span className="block truncate text-[12px] text-[var(--doc-muted)]">{doctor.email}</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-[12px] tabular-nums text-[var(--doc-muted)]">
                        {count} {count === 1 ? 'patient' : 'patients'}
                        <ChevronRight className="size-4 text-[var(--doc-muted-soft)] group-hover:text-[var(--doc-primary)]" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={`${styles.card} p-5 sm:p-6`}>
          <h2 className="text-[16px] font-semibold">Quick actions</h2>
          <div className="mt-4 space-y-2.5">
            {actions.map(({ label, icon: Icon, onClick }) => (
              <button
                key={label}
                type="button"
                onClick={onClick}
                className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] px-3.5 py-3 text-left transition hover:border-[var(--doc-primary-border)] hover:bg-[var(--doc-primary-soft)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white text-[var(--doc-primary)]">
                  <Icon className="size-4" />
                </span>
                <span className="flex-1 text-[13px] font-semibold">{label}</span>
                <ChevronRight className="size-4 shrink-0 text-[var(--doc-muted-soft)] group-hover:text-[var(--doc-primary)]" />
              </button>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
