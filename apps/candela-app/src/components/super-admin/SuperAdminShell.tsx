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
  UsersRound,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { AdminHeader } from '@/components/admin/AdminHeader';
import { DashboardSidebar, useSidebarExpanded, type SidebarItem } from '@/components/admin/DashboardSidebar';
import { DoctorDashboardSkeleton } from '@/components/common/Skeleton';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { EmptyCard } from '@/components/admin/AdminUi';
import { useAuth } from '@/lib/auth-context';
import { useStaffAccess } from '@/lib/use-staff-access';
import { activityPath } from './ActivityPanel';
import { insightsPath } from './InsightsPanel';
import { readSuperAdminSection, superAdminPath, type SuperAdminSection } from './sections';
import { TEAM_PATH } from './team';

/** What each page asks the server for first. Lists that need a reason are not here. */
const PAGE_DATA: Partial<Record<SuperAdminSection, () => string>> = {
  insights: insightsPath,
  hospitals: () => '/api/super-admin/organizations',
  subscriptions: () => '/api/super-admin/metrics',
  games: () => '/api/super-admin/games',
  activity: activityPath,
  announcements: () => '/api/super-admin/announcements',
  team: () => TEAM_PATH,
  audit: () => '/api/super-admin/audit-logs',
  settings: () => '/api/super-admin/settings',
};

/** Shorter names for the bar at the bottom of a phone. */
const PHONE_LABELS: Partial<Record<SuperAdminSection, string>> = {
  patients: 'Calls',
  accounts: 'Accounts',
  subscriptions: 'Trials',
  activity: 'Activity',
  announcements: 'News',
};

/** Side menu, header and access check for every Super Admin page. Employees see only what their role opens. */
export function SuperAdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { session, loading, logout } = useAuth();
  const [expanded, toggleExpanded] = useSidebarExpanded();
  const [navOpen, setNavOpen] = useState(false);
  const { isSuperAdmin, access, can } = useStaffAccess();
  const allowed = isSuperAdmin || session?.user.role === 'employee';

  useEffect(() => {
    if (!loading && !allowed) router.replace('/');
  }, [loading, allowed, router]);

  if (loading || !allowed) return <DoctorDashboardSkeleton />;

  // The add hospital and hospital details pages belong to Hospitals.
  const section = pathname === '/super-admin' ? readSuperAdminSection(searchParams.get('tab')) : 'hospitals';
  const opens = (id: SuperAdminSection) =>
    isSuperAdmin || id === 'overview' || (id !== 'team' && id !== 'audit' && id !== 'settings' && can(id));
  // Adding a hospital is a change, so seeing hospitals is not enough.
  const pageOpen = opens(section) && (pathname !== '/super-admin/add-organization' || can('hospitals', 'manage'));
  const item = (id: SuperAdminSection, label: string, icon: SidebarItem['icon']): SidebarItem => ({
    id,
    label,
    icon,
    active: section === id,
    href: superAdminPath(id),
    loads: PAGE_DATA[id]?.(),
  });
  const groups = [
    {
      label: 'Platform',
      items: [
        item('overview', isSuperAdmin ? 'Overview' : 'Home', LayoutDashboard),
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
        item('team', 'Team', UsersRound),
        item('audit', 'Audit log', ScrollText),
        item('settings', 'Settings', Settings),
      ],
    },
  ]
    .map((group) => ({ ...group, items: group.items.filter(({ id }) => opens(id as SuperAdminSection)) }))
    .filter(({ items }) => items.length > 0);
  // Super Admin has fixed pages in the phone bar. An employee gets the first ones of their role, calls before others.
  const phoneTabs = isSuperAdmin
    ? [
        { id: 'overview', label: 'Overview' },
        { id: 'hospitals', label: 'Hospitals' },
        { id: 'patients', label: 'Calls' },
      ]
    : groups
        .flatMap(({ items }) => items)
        .sort((a, b) => Number(b.id === 'overview') - Number(a.id === 'overview') || Number(b.id === 'patients') - Number(a.id === 'patients'))
        .slice(0, 3)
        .map(({ id, label }) => ({ id, label: PHONE_LABELS[id as SuperAdminSection] ?? label }));

  return (
    <div className={`${styles.doctorShell} ${styles.steadyPage}`}>
      <div className={styles.layoutFrame}>
        <DashboardSidebar
          name={session?.user.name ?? ''}
          subtitle={isSuperAdmin ? 'Super Admin' : (access?.roleName ?? 'Kandela')}
          groups={groups}
          phoneTabs={phoneTabs}
          onSignOut={() => void logout()}
          expanded={expanded}
          onToggleExpanded={toggleExpanded}
          mobileOpen={navOpen}
          onOpenMobile={() => setNavOpen(true)}
          onCloseMobile={() => setNavOpen(false)}
        />
        <div className={styles.mainColumn}>
          <AdminHeader navOpen={navOpen} onOpenNav={() => setNavOpen(true)} />
          <main className={styles.mainContainer}>{pageOpen ? children : <EmptyCard>Your role does not open this page. Ask your Super Admin if you need it.</EmptyCard>}</main>
        </div>
      </div>
    </div>
  );
}
