'use client';

import type { AnnouncementItem, OrganizationSummary } from '@candela/shared';
import { useSearchParams } from 'next/navigation';
import { AccountsPanel } from '@/components/super-admin/AccountsPanel';
import { ActivityPanel } from '@/components/super-admin/ActivityPanel';
import { AnnouncementsPanel } from '@/components/super-admin/AnnouncementsPanel';
import { AuditLogsPanel } from '@/components/super-admin/AuditLogsPanel';
import { GamesPanel } from '@/components/super-admin/GamesPanel';
import { HospitalsPanel } from '@/components/super-admin/HospitalsPanel';
import { InsightsPanel } from '@/components/super-admin/InsightsPanel';
import { Loaded } from '@/components/super-admin/Loaded';
import { PatientsPanel } from '@/components/super-admin/PatientsPanel';
import { SettingsPanel } from '@/components/super-admin/SettingsPanel';
import { SubscriptionsPanel } from '@/components/super-admin/SubscriptionsPanel';
import { EmployeeHome } from '@/components/super-admin/EmployeeHome';
import { TeamPanel } from '@/components/super-admin/TeamPanel';
import { SuperAdminOverview } from '@/components/super-admin/SuperAdminOverview';
import { ScreenHeading } from '@/components/super-admin/SuperAdminUi';
import { readSuperAdminSection } from '@/components/super-admin/sections';
import { useStaffAccess } from '@/lib/use-staff-access';

export default function SuperAdminPage() {
  const searchParams = useSearchParams();
  const { isSuperAdmin } = useStaffAccess();
  switch (readSuperAdminSection(searchParams.get('tab'))) {
    case 'hospitals':
      return (
        <Loaded<OrganizationSummary[]> key="hospitals" path="/api/super-admin/organizations">
          {(hospitals) => <HospitalsPanel hospitals={hospitals} />}
        </Loaded>
      );
    case 'insights':
      return <InsightsPanel />;
    case 'patients':
      return (
        <>
          <ScreenHeading
            title="Spark calls"
            description="See who has stopped practising or finished their trial, and keep a record of calls."
          />
          <PatientsPanel key={searchParams.get('care')} initialCare={searchParams.get('care')} />
        </>
      );
    case 'accounts':
      return <AccountsPanel />;
    case 'subscriptions':
      return <SubscriptionsPanel />;
    case 'games':
      return <GamesPanel />;
    case 'activity':
      return <ActivityPanel />;
    case 'audit':
      return <AuditLogsPanel />;
    case 'announcements':
      return (
        <Loaded<AnnouncementItem[]> key="announcements" path="/api/super-admin/announcements">
          {(announcements, reload) => (
            <AnnouncementsPanel
              announcements={announcements}
              composeOnOpen={searchParams.get('new') === '1'}
              onChanged={reload}
            />
          )}
        </Loaded>
      );
    case 'team':
      return <TeamPanel />;
    case 'settings':
      return <SettingsPanel />;
    default:
      return isSuperAdmin ? <SuperAdminOverview /> : <EmployeeHome />;
  }
}
