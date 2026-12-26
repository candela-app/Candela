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
      <PageHeading
        title="Invitations"
        description="Patients who have not opened their account yet."
        action={
          <button type="button" disabled={!canInvite} onClick={onInvite} className={styles.primaryBtn}>
            Invite a patient
          </button>
        }
      />
      <Caseload>
        {({ patients }, reload) => (
          <SearchedPatients
            patients={patients.filter((patient) => !patient.accountActivated)}
            empty="No invitations are waiting. Every patient has opened their account."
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

function Invitation({ patient, onSent }: { patient: CaseloadPatient; onSent: () => Promise<void> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const state = invitationState(patient.invitationExpiresAt);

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
    <li {...letterRow(patient.name)} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
      <PatientName name={patient.name} detail={`${patient.email} · added ${shortDate(patient.createdAt)}`} />
      <div className="flex flex-wrap items-center gap-3">
        {state === 'expired' ? (
          <Badge tone="error">Link expired</Badge>
        ) : (
          <Badge tone={state === 'expiring' ? 'warning' : 'neutral'}>
            Link works until {shortDate(patient.invitationExpiresAt!)}
          </Badge>
        )}
        <button type="button" disabled={busy} onClick={() => void sendAgain()} className={styles.secondaryBtn}>
          {busy ? 'Sending…' : 'Send again'}
        </button>
      </div>
    </li>
  );
}
