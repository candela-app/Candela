'use client';

import type { OrganizationSummary } from '@candela/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AdministratorDialog } from '@/components/admin/AdministratorDialog';
import { formatDate } from '@/components/admin/admin-types';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { HospitalStatusBadge } from '@/components/super-admin/HospitalsPanel';
import { Loaded, messageOf } from '@/components/super-admin/Loaded';
import { ReasonDialog } from '@/components/super-admin/ReasonDialog';
import { ContactLink, Facts, Initials } from '@/components/super-admin/SuperAdminUi';
import { superAdminPath } from '@/components/super-admin/sections';
import { api, withEmergencyReason } from '@/lib/api';
import { useStaffAccess } from '@/lib/use-staff-access';
import { useToast } from '@/lib/toast-context';

function HospitalDetails({ org, reload }: { org: OrganizationSummary; reload: () => Promise<void> }) {
  const toast = useToast();
  const { can, showContact } = useStaffAccess();
  const [changingStatus, setChangingStatus] = useState(false);
  const [sending, setSending] = useState(false);
  const [addingAdmin, setAddingAdmin] = useState(false);
  const paused = Boolean(org.pausedAt);

  async function resend() {
    setSending(true);
    try {
      const { emailSent } = await api<{ emailSent: boolean }>(`/api/super-admin/organizations/${org.id}/invitations/resend`, {
        method: 'POST',
      });
      if (emailSent) toast.success(`Invitation sent to ${org.adminEmail ?? org.adminName}. Earlier links no longer work.`);
      else toast.error('The invitation email could not be sent. Please try again shortly.');
    } catch (err) {
      toast.error(messageOf(err, 'We could not send the invitation. Please try again.'));
    } finally {
      setSending(false);
    }
  }

  const contactEmail = org.contactEmail !== org.adminEmail ? org.contactEmail : null;
  const canManage = can('hospitals', 'manage');

  return (
    <>
      <section className={`${styles.card} max-w-[720px] p-4 sm:p-6`}>
        <div className="flex items-center gap-3">
          <Initials name={org.name} />
          <h1 className="min-w-0 flex-1 break-words text-[19px] font-semibold leading-6">{org.name}</h1>
          <HospitalStatusBadge hospital={org} />
        </div>
        <div className="mt-3 border-t border-[var(--doc-border)] pt-1">
          <Facts
            items={[
              ['Paused since', org.pausedAt && formatDate(org.pausedAt)],
              ['Administrator', org.adminName ?? 'None yet'],
              ['Email', showContact && org.adminEmail ? <ContactLink href={`mailto:${org.adminEmail}`}>{org.adminEmail}</ContactLink> : null],
              ['Phone', showContact && org.adminPhone ? <ContactLink href={`tel:${org.adminPhone}`}>{org.adminPhone}</ContactLink> : null],
              ['Hospital email', showContact && contactEmail ? <ContactLink href={`mailto:${contactEmail}`}>{contactEmail}</ContactLink> : null],
              ['Code', org.code],
              ['Joined', formatDate(org.createdAt)],
            ]}
          />
        </div>
        {canManage ? (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--doc-border)] pt-4 max-sm:[&>button]:min-h-[44px] max-sm:[&>button]:w-full">
            {org.adminName ? null : (
              <button type="button" onClick={() => setAddingAdmin(true)} className={styles.primaryBtn}>
                Add administrator
              </button>
            )}
            {org.adminInvitationPending ? (
              <button type="button" disabled={sending} onClick={() => void resend()} className={styles.primaryBtn}>
                {sending ? 'Sending…' : 'Send invitation again'}
              </button>
            ) : null}
            <button type="button" onClick={() => setChangingStatus(true)} className={styles.secondaryBtn}>
              {paused ? 'Make active again' : 'Pause hospital'}
            </button>
          </div>
        ) : null}
      </section>
      <p className="text-[13px] text-[var(--doc-muted)]">Only the hospital can see its doctors, Sparks and practice.</p>

      {addingAdmin ? (
        <AdministratorDialog
          path={`/api/super-admin/organizations/${org.id}/administrators`}
          onClose={() => setAddingAdmin(false)}
          onAdded={reload}
        />
      ) : null}
      {changingStatus ? (
        <ReasonDialog
          title={paused ? `Make ${org.name} active again?` : `Pause ${org.name}?`}
          description={
            paused
              ? 'Its administrators and doctors will be able to sign in again.'
              : 'Its administrators are signed out and cannot sign in. Doctors who work only here are signed out too. Doctors who also work elsewhere lose access to this hospital’s Spark records. Sparks can still practise, and nothing is deleted.'
          }
          note="The reason is recorded, and the hospital’s administrators get an email about the change."
          action={paused ? 'Make active' : 'Pause hospital'}
          onClose={() => setChangingStatus(false)}
          onSubmit={async (reason) => {
            await api(
              `/api/super-admin/organizations/${org.id}/${paused ? 'resume' : 'pause'}`,
              withEmergencyReason(reason, { method: 'POST' }),
            );
            toast.success(paused ? 'Hospital is active again' : 'Hospital paused');
            setChangingStatus(false);
            await reload();
          }}
        />
      ) : null}
    </>
  );
}

export default function OrganizationDetailPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <>
      <Link href={superAdminPath('hospitals')} className={`${styles.secondaryBtn} self-start`}>
        <ArrowLeft className="size-3.5" />
        All hospitals
      </Link>
      <Loaded<OrganizationSummary> path={`/api/super-admin/organizations/${id}`}>
        {(org, reload) => <HospitalDetails org={org} reload={reload} />}
      </Loaded>
    </>
  );
}
