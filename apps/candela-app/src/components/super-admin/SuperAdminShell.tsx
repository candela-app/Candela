'use client';

import {
  Activity,
  Building2,
  CreditCard,
  Gamepad2,
  KeyRound,
  Lightbulb,
  LayoutDashboard,
  Megaphone,
  Phone,
  ScrollText,
  Settings,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { AdminHeader } from '@/components/admin/AdminHeader';
import { DashboardSidebar, useSidebarExpanded, type SidebarItem } from '@/components/admin/DashboardSidebar';
import { DoctorDashboardSkeleton } from '@/components/common/Skeleton';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { useAuth } from '@/lib/auth-context';
import { activityPath } from './ActivityPanel';
import { insightsPath } from './InsightsPanel';
import { readSuperAdminSection, superAdminPath, type SuperAdminSection } from './sections';

/** What each page asks the server for first. Lists that need a reason are not here. */
const PAGE_DATA: Partial<Record<SuperAdminSection, () => string>> = {
  insights: insightsPath,
  hospitals: () => '/api/super-admin/organizations',
  subscriptions: () => '/api/super-admin/metrics',
  games: () => '/api/super-admin/games',
  activity: activityPath,
  announcements: () => '/api/super-admin/announcements',
  audit: () => '/api/super-admin/audit-logs',
  settings: () => '/api/super-admin/settings',
};

/** Side menu, header and access check for every Super Admin page. */
export function SuperAdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { session, loading, logout } = useAuth();
  const [expanded, toggleExpanded] = useSidebarExpanded();
  const [navOpen, setNavOpen] = useState(false);
  const allowed = session?.user.role === 'super_admin';

  useEffect(() => {
    if (!loading && !allowed) router.replace('/');
  }, [loading, allowed, router]);

  if (loading || !allowed) return <DoctorDashboardSkeleton />;

  // The add hospital and hospital details pages belong to Hospitals.
  const section = pathname === '/super-admin' ? readSuperAdminSection(searchParams.get('tab')) : 'hospitals';
  const item = (id: SuperAdminSection, label: string, icon: SidebarItem['icon']): SidebarItem => ({
    id,
    label,
    icon,
    active: section === id,
    href: superAdminPath(id),
    loads: PAGE_DATA[id]?.(),
  });

  return (
    <div className={`${styles.doctorShell} ${styles.steadyPage}`}>
      <div className={styles.layoutFrame}>
        <DashboardSidebar
          name={session.user.name}
          subtitle="Super Admin"
          groups={[
            {
              label: 'Platform',
              items: [
                item('overview', 'Overview', LayoutDashboard),
                item('insights', 'Insights', Lightbulb),
                item('hospitals', 'Hospitals', Building2),
                item('patients', 'Spark calls', Phone),
                item('accounts', 'Users and access', KeyRound),
              ],
            },
            {
              label: 'Product',
              items: [
                item('subscriptions', 'Subscriptions', CreditCard),
                item('games', 'Games', Gamepad2),
                item('activity', 'Platform activity', Activity),
              ],
            },
            {
              label: 'System',
              items: [
                item('announcements', 'Announcements', Megaphone),
                item('audit', 'Audit log', ScrollText),
                item('settings', 'Settings', Settings),
              ],
            },
          ]}
          phoneTabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'hospitals', label: 'Hospitals' },
            { id: 'patients', label: 'Calls' },
          ]}
          onSignOut={() => void logout()}
          expanded={expanded}
          onToggleExpanded={toggleExpanded}
          mobileOpen={navOpen}
          onOpenMobile={() => setNavOpen(true)}
          onCloseMobile={() => setNavOpen(false)}
        />
        <div className={styles.mainColumn}>
          <AdminHeader navOpen={navOpen} onOpenNav={() => setNavOpen(true)} />
          <main className={styles.mainContainer}>{children}</main>
        </div>
      </div>
    </div>
  );
}
