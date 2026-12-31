'use client';

import { useState } from 'react';
import { invitationState, type CaseloadPatient, type PatientInvitationDelivery } from '@candela/shared';
import { letterRow } from '@/components/common/AlphabetList';
import { Badge, PageHeading } from '@/components/admin/AdminUi';
import { messageOf } from '@/components/super-admin/Loaded';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { Caseload, PatientName, SearchedPatients, shortDate } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';

export function DoctorInvitations({ canInvite, onInvite }: { canInvite: boolean; onInvite: () => void }) {
  return (
    <>
      <div className="max-sm:[&_p]:hidden">
        <PageHeading
          title="Invitations"
          description="Sparks who have not opened their account yet."
          action={
            <button type="button" disabled={!canInvite} onClick={onInvite} className={styles.primaryBtn}>
              Invite a Spark
            </button>
          }
        />
      </div>
      <Caseload>
        {({ patients }, reload) => (
          <SearchedPatients
            patients={patients.filter((patient) => !patient.accountActivated)}
            empty="No invitations are waiting. Every Spark has opened their account."
          >
            {(shown) => (
              <ul className={`${styles.card} divide-y divide-[var(--doc-border)] px-4 sm:px-5`}>
                {shown.map((patient) => (
                  <Invitation key={patient.id} patient={patient} onSent={reload} />
                ))}
              </ul>
            )}
          </SearchedPatients>
        )}
      </Caseload>
    </>
  );
}

const STATE_COLOR = {
  waiting: 'text-[var(--doc-muted)]',
  expiring: 'font-medium text-[var(--doc-warning-text)]',
  expired: 'font-medium text-red-700',
};

function Invitation({ patient, onSent }: { patient: CaseloadPatient; onSent: () => Promise<void> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const state = invitationState(patient.invitationExpiresAt);
  const text = state === 'expired' ? 'Link expired' : `Link works until ${shortDate(patient.invitationExpiresAt!)}`;

  async function sendAgain() {
    setBusy(true);
    try {
      const result = await api<PatientInvitationDelivery>(`/api/doctors/me/patients/${patient.id}/invitations/resend`, {
        method: 'POST',
      });
      if (result.emailSent) toast.success(`Invitation sent to ${patient.email}.`);
      else toast.error('The email could not be sent. Please try again later.');
      await onSent();
    } catch (err) {
      toast.error(messageOf(err, 'The invitation could not be sent.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li {...letterRow(patient.name)} className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <PatientName name={patient.name} detail={patient.email} />
        {/* On phones, under the name instead of beside it. */}
        <p className={`mt-0.5 pl-12 text-[12px] leading-4 sm:hidden ${STATE_COLOR[state]}`}>{text}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="max-sm:hidden">
          <Badge tone={state === 'expired' ? 'error' : state === 'expiring' ? 'warning' : 'neutral'}>{text}</Badge>
        </span>
        <button
          type="button"
          disabled={busy}
          aria-label={`Send the invitation to ${patient.name} again`}
          onClick={() => void sendAgain()}
          className={`${styles.secondaryBtn} min-h-[40px] whitespace-nowrap`}
        >
          {busy ? 'Sending…' : 'Send again'}
        </button>
      </div>
    </li>
  );
}
