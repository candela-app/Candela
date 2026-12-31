'use client';

import {
  ArrowLeftRight,
  Building2,
  ChartLine,
  CircleHelp,
  ClipboardList,
  FolderOpen,
  Gamepad2,
  HeartHandshake,
  History,
  LayoutDashboard,
  Lightbulb,
  MailPlus,
  Megaphone,
  UserCircle,
  Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type { SessionUser } from '@candela/shared';
import { doctorDisplayName } from '@/components/admin/admin-types';
import { DashboardSidebar, useSidebarExpanded, type SidebarItem } from '@/components/admin/DashboardSidebar';
import { CopyButton } from '@/components/ui/CopyButton';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { caseloadPath } from './CaseloadUi';
import { firstCaseloadAnalyticsPath } from './DoctorCaseloadAnalytics';
import styles from './DoctorDashboard.module.css';
import { insightsPath } from './DoctorInsights';
import { recentPracticePath } from './DoctorRecentPractice';
import { doctorPath, type DoctorSection } from './sections';

/** What each page asks the server for first. */
const PAGE_DATA: Partial<Record<DoctorSection, () => string>> = {
  invitations: caseloadPath,
  prescriptions: caseloadPath,
  review: caseloadPath,
  records: caseloadPath,
  sessions: recentPracticePath,
  insights: insightsPath,
  analytics: firstCaseloadAnalyticsPath,
  account: () => '/api/me/profile',
};

/** Side menu for every doctor page. The page brings its own header. */
export function DoctorShell({
  session,
  active,
  pendingTransfers = 0,
  header,
  children,
}: {
  session: SessionUser;
  active: DoctorSection;
  pendingTransfers?: number;
  header: (nav: { navOpen: boolean; onOpenNav: () => void }) => ReactNode;
  children: ReactNode;
}) {
  const [expanded, toggleExpanded] = useSidebarExpanded();
  const [navOpen, setNavOpen] = useState(false);
  const { logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const docId = session.doctor?.referralCode;
  const item = (id: DoctorSection, label: string, icon: SidebarItem['icon'], badge?: number): SidebarItem => ({
    id,
    label,
    icon,
    badge,
    active: active === id,
    href: doctorPath(id),
    loads: PAGE_DATA[id]?.(),
  });

  async function signOut() {
    await logout();
    toast.info('Signed out successfully.');
    router.replace('/');
  }

  return (
    <div className={`${styles.doctorShell} ${styles.steadyPage}`}>
      <div className={styles.layoutFrame}>
        <DashboardSidebar
          navLabel="Doctor navigation"
          name={doctorDisplayName(session.user.name)}
          subtitle={session.organization?.name ?? 'Doctor'}
          extra={
            docId ? (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-[10px] bg-white py-1 pl-2.5 pr-1">
                <p className="min-w-0 truncate text-[13px]">
                  <span className="text-[11px] text-[var(--doc-muted)]">DocID </span>
                  <span className="select-all font-bold tracking-[0.08em]">{docId}</span>
                </p>
                <CopyButton
                  text={docId}
                  label="DocID"
                  iconSize={14}
                  className="size-7 shrink-0 rounded-lg text-[var(--doc-primary)] hover:bg-[var(--doc-primary-soft)]"
                />
              </div>
            ) : null
          }
          groups={[
            {
              label: 'Workspace',
              items: [
                item('overview', 'Overview', LayoutDashboard),
                item('patients', 'My Sparks', Users),
                item('invitations', 'Invitations', MailPlus),
                item('prescriptions', 'Prescriptions', ClipboardList),
                item('transfers', 'Transfers', ArrowLeftRight, pendingTransfers),
              ],
            },
            {
              label: 'Follow-up',
              items: [
                item('review', 'Sparks to review', HeartHandshake),
                item('sessions', 'Recent practice', History),
                item('records', 'Hospital records', FolderOpen),
              ],
            },
            {
              label: 'Insights',
              items: [
                item('insights', 'Insights', Lightbulb),
                item('analytics', 'Analytics', ChartLine),
                item('games', 'Games guide', Gamepad2),
              ],
            },
            {
              label: 'Account',
              items: [
                item('clinics', 'My clinics', Building2),
                item('announcements', 'Announcements', Megaphone),
                item('account', 'My profile', UserCircle),
                item('help', 'Help', CircleHelp),
              ],
            },
          ]}
          phoneTabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'patients', label: 'Sparks' },
            { id: 'prescriptions', label: 'Prescriptions' },
          ]}
          onSignOut={() => void signOut()}
          expanded={expanded}
          onToggleExpanded={toggleExpanded}
          mobileOpen={navOpen}
          onOpenMobile={() => setNavOpen(true)}
          onCloseMobile={() => setNavOpen(false)}
        />
        <div className={styles.mainColumn}>
          {header({ navOpen, onOpenNav: () => setNavOpen(true) })}
          {children}
        </div>
      </div>
    </div>
  );
}
