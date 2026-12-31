'use client';

import { invitationState, type DoctorCaseload, type PatientSummary } from '@candela/shared';
import { Check, Clock, MailWarning, MailX, type LucideIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Skeleton } from '@/components/common/Skeleton';
import { useLoad } from '@/lib/use-load';
import { caseloadPath } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';

const TONES = {
  good: 'bg-emerald-50 text-emerald-700',
  wait: 'bg-shell-hover text-shell-text',
  warn: 'bg-amber-50 text-amber-800',
  bad: 'bg-red-50 text-red-700',
};

function when(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Whether the Spark has joined, until when the link in the email works, and one button. */
export function DoctorPatientInvitation({
  patient,
  sent,
  busy,
  onSend,
}: {
  patient: PatientSummary;
  /** What happened to the email that was sent just now. */
  sent: { status: 'sent' | 'failed'; expiresAt: string | null } | null;
  busy: boolean;
  onSend: () => void;
}) {
  const joined = patient.accountActivated === true;
  // The date is only in the list of all Sparks.
  const path = useMemo(caseloadPath, []);
  const load = useLoad<DoctorCaseload>(joined ? null : path);
  const saved = load.data?.patients.find(({ id }) => id === patient.id);
  const known = Boolean(sent?.expiresAt || saved);
  const expiresAt = sent?.expiresAt ?? saved?.invitationExpiresAt ?? null;

  let icon: LucideIcon = Clock;
  let tone: keyof typeof TONES = 'wait';
  let title = 'Not joined yet';
  let text = 'They join by choosing a password from the link in the email.';
  let urgent = false;
  if (joined) {
    [icon, tone, title] = [Check, 'good', 'Joined'];
    text = 'This Spark has opened their account, so there is no invitation to send.';
  } else if (sent?.status === 'failed') {
    [icon, tone, title, urgent] = [MailWarning, 'bad', 'The email was not sent', true];
    text = 'Check the address below, then try again in a few minutes.';
  } else if (known && invitationState(expiresAt) === 'expired') {
    [icon, tone, title, urgent] = [MailX, 'warn', 'The link has expired', true];
    text = 'Send a new invitation, so they can choose a password and join.';
  } else if (sent?.status === 'sent') {
    [icon, tone, title] = [Check, 'good', 'Invitation sent'];
  }
  const Icon = icon;
  const showDate = !joined && !urgent && expiresAt;

  return (
    <section className={`${styles.card} max-w-[560px] p-4 text-shell-text sm:p-6`}>
      <div className="flex items-start gap-3.5" role="status">
        <span aria-hidden className={`flex size-11 shrink-0 items-center justify-center rounded-full ${TONES[tone]}`}>
          <Icon className="size-[22px]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[20px] font-semibold leading-7">{title}</h2>
          <p className="text-pretty text-[14px] leading-5 text-shell-muted">{text}</p>
        </div>
      </div>
      {joined ? null : (
        <>
          <dl className="mt-4 divide-y divide-shell-border border-y border-shell-border text-[14px] leading-5">
            <div className="py-2.5">
              <dt className="text-[12px] leading-4 text-shell-muted">Email</dt>
              <dd className="break-words font-semibold">{patient.email}</dd>
            </div>
            {!known && load.loading ? (
              <div className="py-2.5">
                <Skeleton className="h-9 w-[180px] rounded-[8px]" />
              </div>
            ) : showDate ? (
              <div className="py-2.5">
                <dt className="text-[12px] leading-4 text-shell-muted">Link works until</dt>
                <dd className="font-semibold tabular-nums">{when(expiresAt)}</dd>
              </div>
            ) : null}
          </dl>
          <button
            type="button"
            onClick={onSend}
            disabled={busy}
            className={`${urgent ? styles.primaryBtn : styles.secondaryBtn} mt-4 min-h-[44px] max-sm:w-full`}
          >
            {busy ? 'Sending…' : urgent ? 'Send a new invitation' : 'Send again'}
          </button>
          {urgent ? null : <p className="mt-2 text-[12px] leading-4 text-shell-muted">A new email comes with a new link. The old link then stops working.</p>}
        </>
      )}
    </section>
  );
}
