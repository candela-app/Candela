'use client';

import type { OrganizationSummary } from '@candela/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AdministratorDialog } from '@/components/admin/AdministratorDialog';
import { formatDate, initials } from '@/components/admin/admin-types';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { HospitalStatusBadge } from '@/components/super-admin/HospitalsPanel';
import { Loaded, messageOf } from '@/components/super-admin/Loaded';
import { ReasonDialog } from '@/components/super-admin/ReasonDialog';
import { superAdminPath } from '@/components/super-admin/sections';
import { api, withEmergencyReason } from '@/lib/api';
import { useToast } from '@/lib/toast-context';

function HospitalDetails({ org, reload }: { org: OrganizationSummary; reload: () => Promise<void> }) {
  const toast = useToast();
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
      if (emailSent) toast.success(`Invitation sent to ${org.adminEmail}. Earlier links no longer work.`);
      else toast.error('The invitation email could not be sent. Please try again shortly.');
    } catch (err) {
      toast.error(messageOf(err, 'We could not send the invitation. Please try again.'));
    } finally {
      setSending(false);
    }
  }

  const details = [
    ['Hospital code', org.code],
    ['Contact email', org.contactEmail ?? 'Not set'],
    ['Administrator', org.adminName ?? 'None'],
    ['Administrator’s email', org.adminEmail ?? 'Not set'],
    ['Administrator’s phone', org.adminPhone ?? 'Not set'],
    ['Joined', formatDate(org.createdAt)],
  ];

  return (
    <>
      <section className={`${styles.card} flex flex-col justify-between gap-4 p-5 sm:p-6 md:flex-row md:items-center`}>
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-[13px] bg-[var(--doc-accent)] text-[15px] font-bold text-[var(--doc-on-accent)]"
          >
            {initials(org.name)}
          </span>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="break-words text-[18px] font-semibold">{org.name}</h1>
            <HospitalStatusBadge hospital={org} showDate />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {org.adminEmail ? null : (
            <button type="button" onClick={() => setAddingAdmin(true)} className={styles.primaryBtn}>
              Add administrator
            </button>
          )}
          {org.adminInvitationPending ? (
            <button type="button" disabled={sending} onClick={() => void resend()} className={styles.secondaryBtn}>
              {sending ? 'Sending…' : 'Send invitation again'}
            </button>
          ) : null}
          <button type="button" onClick={() => setChangingStatus(true)} className={styles.secondaryBtn}>
            {paused ? 'Make active again' : 'Pause hospital'}
          </button>
        </div>
      </section>

      <dl className={`${styles.card} grid gap-x-6 gap-y-5 p-5 text-[13px] sm:grid-cols-2 sm:p-6 lg:grid-cols-3`}>
        {details.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[var(--doc-muted)]">{label}</dt>
            <dd className="mt-0.5 break-words font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[13px] text-[var(--doc-muted)]">
        Its doctors, patients and practice are visible only to the hospital.
      </p>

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
              : 'Its administrators are signed out and cannot sign in. Doctors who work only here are signed out too. Doctors who also work elsewhere lose access to this hospital’s patient records. Patients can still practise, and nothing is deleted.'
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
