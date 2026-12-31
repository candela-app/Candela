'use client';

import {
  Award,
  Building2,
  CalendarDays,
  ChartLine,
  CircleHelp,
  ClipboardList,
  CreditCard,
  Gamepad2,
  History,
  Images,
  LayoutDashboard,
  Megaphone,
  Settings,
  Shield,
  Stethoscope,
  UserCircle,
} from 'lucide-react';
import { useState, type ReactNode, type Ref, type UIEvent } from 'react';
import patientStyles from '@/app/dashboard/PatientShell.module.css';
import { AdminHeader } from '@/components/admin/AdminHeader';
import { DashboardSidebar, useSidebarExpanded, type SidebarItem } from '@/components/admin/DashboardSidebar';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { useAnnouncements } from '@/lib/use-announcements';
import type { PatientPage } from './sections';

/** What each page asks the server for first. The other pages use what is loaded already. */
const PAGE_DATA: Partial<Record<PatientPage | 'home', string>> = {
  records: '/api/me/device-records',
  doctor: '/api/me/plan-changes',
  photos: '/api/familiar-faces',
  account: '/api/me/profile',
  settings: '/api/me/reminders',
  privacy: '/api/me/record-access',
};

export type PatientAnnouncements = ReturnType<typeof useAnnouncements>;

const SCROLL =
  'h-dvh overflow-y-auto overscroll-y-contain touch-pan-y [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden';

/** Side menu and header for every patient page except the games themselves. */
export function PatientShell({
  name,
  subtitle,
  active,
  showPhotos,
  onOpen,
  onBack,
  onSignOut,
  scrollRef,
  onScroll,
  children,
}: {
  name: string;
  subtitle: string;
  active: PatientPage | 'home';
  /** Family photos are only used by the Familiar Faces game. */
  showPhotos: boolean;
  onOpen: (page: PatientPage | 'home') => void;
  onBack?: () => void;
  onSignOut: () => void;
  scrollRef: Ref<HTMLDivElement>;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  children: (announcements: PatientAnnouncements) => ReactNode;
}) {
  const [expanded, toggleExpanded] = useSidebarExpanded();
  const [navOpen, setNavOpen] = useState(false);
  const announcements = useAnnouncements();
  const item = (id: PatientPage | 'home', label: string, icon: SidebarItem['icon']): SidebarItem => ({
    id,
    label,
    icon,
    active: active === id,
    onSelect: () => onOpen(id),
    loads: PAGE_DATA[id],
  });

  return (
    <div className={`${styles.doctorShell} ${patientStyles.userShellFont} ${patientStyles.patientTheme}`}>
      <div className={styles.layoutFrame}>
        <DashboardSidebar
          navLabel="Spark navigation"
          name={name}
          subtitle={subtitle}
          groups={[
            {
              label: 'Practice',
              items: [
                item('home', 'Home', LayoutDashboard),
                item('plan', 'Your plan', ClipboardList),
                item('games', 'All games', Gamepad2),
                item('calendar', 'Calendar', CalendarDays),
              ],
            },
            {
              label: 'Progress',
              items: [
                item('analytics', 'My progress', ChartLine),
                item('history', 'Sessions', History),
                item('achievements', 'Achievements', Award),
                item('records', 'Hospital records', Building2),
              ],
            },
            {
              label: 'Care',
              items: [
                item('doctor', 'My doctor', Stethoscope),
                ...(showPhotos ? [item('photos', 'Family photos', Images)] : []),
                item('announcements', 'Announcements', Megaphone),
              ],
            },
            {
              label: 'Account',
              items: [
                item('account', 'Profile', UserCircle),
                item('settings', 'Settings', Settings),
                item('privacy', 'Privacy', Shield),
                item('subscription', 'Subscription', CreditCard),
                item('help', 'Help', CircleHelp),
              ],
            },
          ]}
          phoneTabs={[
            { id: 'home', label: 'Home' },
            { id: 'plan', label: 'Your plan' },
            { id: 'analytics', label: 'Progress' },
          ]}
          onSignOut={onSignOut}
          expanded={expanded}
          onToggleExpanded={toggleExpanded}
          mobileOpen={navOpen}
          onOpenMobile={() => setNavOpen(true)}
          onCloseMobile={() => setNavOpen(false)}
        />
        <div ref={scrollRef} onScroll={onScroll} className={`${styles.mainColumn} ${SCROLL}`}>
          <AdminHeader
            navOpen={navOpen}
            onOpenNav={() => setNavOpen(true)}
            onBack={onBack}
            announcements={announcements}
          />
          {children(announcements)}
        </div>
      </div>
    </div>
  );
}
