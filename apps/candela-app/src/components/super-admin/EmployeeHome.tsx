'use client';

import { STAFF_PAGES } from '@candela/shared';
import { FlaskConical } from 'lucide-react';
import { EmptyCard, PageHeading } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { useAuth } from '@/lib/auth-context';
import { useStaffAccess } from '@/lib/use-staff-access';
import { superAdminPath } from './sections';
import { Row, Rows } from './SuperAdminUi';

/** The first page of an employee: only what their role opens. */
export function EmployeeHome() {
  const { session } = useAuth();
  const { access, can } = useStaffAccess();
  const pages = STAFF_PAGES.filter(({ id }) => can(id));
  return (
    <>
      <PageHeading title={`Welcome, ${session?.user.name ?? ''}`} description={`Your role at Kandela: ${access?.roleName ?? 'none'}`} />
      {pages.length > 0 ? (
        <Rows>
          {pages.map(({ id, label, view, manage }) => (
            <li key={id}>
              <Row href={superAdminPath(id)} title={label} line={manage && can(id, 'manage') ? `${view}. ${manage}` : view} />
            </li>
          ))}
        </Rows>
      ) : null}
      {access?.openTestApp ? (
        <section className={`${styles.card} flex items-start gap-3 p-4 sm:p-5`}>
          <FlaskConical aria-hidden className="mt-0.5 size-5 shrink-0 text-[var(--doc-primary)]" strokeWidth={1.8} />
          <div>
            <h2 className="text-[14px] font-semibold">Test app</h2>
            <p className="mt-0.5 text-[13px] leading-[21px] text-[var(--doc-muted)]">
              The test app is not ready yet. You will open it from here.
            </p>
          </div>
        </section>
      ) : null}
      {pages.length === 0 && !access?.openTestApp ? (
        <EmptyCard>Your role does not open any pages yet. Ask your Super Admin.</EmptyCard>
      ) : null}
    </>
  );
}
