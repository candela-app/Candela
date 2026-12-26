import { Suspense, type ReactNode } from 'react';
import { DoctorDashboardSkeleton } from '@/components/common/Skeleton';
import { SuperAdminShell } from '@/components/super-admin/SuperAdminShell';

export default function SuperAdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<DoctorDashboardSkeleton />}>
      <SuperAdminShell>{children}</SuperAdminShell>
    </Suspense>
  );
}
