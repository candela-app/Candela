'use client';

import {
  Activity,
  ArrowLeftRight,
  Building2,
  ChartColumn,
  CircleHelp,
  FolderOpen,
  History,
  LayoutDashboard,
  Lightbulb,
  MailPlus,
  Megaphone,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react';
import type { AdminSection } from './admin-types';
import { hospitalInsightsPath } from './AdminInsights';
import { patientActivityPath } from './AdminPatientActivity';
import { monthlyReportPath } from './AdminReports';
import { DashboardSidebar, type SidebarItem } from './DashboardSidebar';

/** What each page asks the server for first. */
const PAGE_DATA: Partial<Record<AdminSection, () => string>> = {
  invitations: () => '/api/admin/invitations',
  insights: hospitalInsightsPath,
  activity: patientActivityPath,
  reports: monthlyReportPath,
  devices: () => '/api/admin/device-records',
  administrators: () => '/api/admin/administrators',
  log: () => '/api/admin/activity-log',
};

interface AdminSidebarProps {
  activeSection: AdminSection;
  adminName: string;
  subtitle: string;
  unreadAnnouncements: number;
  onSelectSection: (section: AdminSection) => void;
  onSignOut: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  mobileOpen: boolean;
  onOpenMobile: () => void;
  onCloseMobile: () => void;
}

export function AdminSidebar({ activeSection, adminName, unreadAnnouncements, onSelectSection, ...shell }: AdminSidebarProps) {
  const item = (id: AdminSection, label: string, icon: SidebarItem['icon'], badge?: number): SidebarItem => ({
    id,
    label,
    icon,
    badge,
    active: activeSection === id,
    onSelect: () => onSelectSection(id),
    loads: PAGE_DATA[id]?.(),
  });
  return (
    <DashboardSidebar
      {...shell}
      name={adminName}
      phoneTabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'doctors', label: 'Doctors' },
        { id: 'patients', label: 'Sparks' },
      ]}
      groups={[
        {
          label: 'Workspace',
          items: [
            item('overview', 'Overview', LayoutDashboard),
            item('doctors', 'Doctors', Stethoscope),
            item('patients', 'Sparks', Users),
            item('invitations', 'Invitations', MailPlus),
            item('transfers', 'Transfers', ArrowLeftRight),
          ],
        },
        {
          label: 'Insights',
          items: [
            item('insights', 'Insights', Lightbulb),
            item('activity', 'Spark activity', Activity),
            item('reports', 'Reports', ChartColumn),
            item('devices', 'Device records', FolderOpen),
          ],
        },
        { label: 'Communication', items: [item('announcements', 'Announcements', Megaphone, unreadAnnouncements)] },
        {
          label: 'Organisation',
          items: [
            item('organization', 'Organisation profile', Building2),
            item('administrators', 'Administrators', ShieldCheck),
            item('log', 'Activity log', History),
            item('help', 'Help', CircleHelp),
          ],
        },
      ]}
    />
  );
}
