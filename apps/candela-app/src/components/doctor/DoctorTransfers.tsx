'use client';

import { invitationState, type IncomingDocIdRequest, type PatientSummary } from '@candela/shared';
import { ArrowLeftRight, Check, ChevronRight, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { initials } from '@/components/admin/admin-types';
import { CopyButton } from '@/components/ui/CopyButton';
import { patientPath } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** Sparks who asked for this doctor. The one whose request ends first is on top. */
export function DoctorTransfers({
  requests,
  loading,
  error,
  patients,
  referralCode,
  onRetry,
  onSettle,
}: {
  requests: IncomingDocIdRequest[];
  loading: boolean;
  error: string;
  /** The doctor's Sparks, to open the one just accepted. */
  patients: PatientSummary[];
  referralCode: string | null;
  onRetry: () => void;
  /** Resolves to true when the answer was saved. */
  onSettle: (id: string, accept: boolean) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState<{ id: string; accept: boolean } | null>(null);
  const [declining, setDeclining] = useState<IncomingDocIdRequest | null>(null);
  const [accepted, setAccepted] = useState<IncomingDocIdRequest | null>(null);
  const waiting = [...requests].sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  const joined = accepted && patients.find(({ email }) => email === accepted.patientEmail);

  async function answer(request: IncomingDocIdRequest, accept: boolean) {
    setBusy({ id: request.id, accept });
    const saved = await onSettle(request.id, accept);
    setBusy(null);
    setDeclining(null);
    if (saved) setAccepted(accept ? request : null);
  }

  return (
    <div className="max-w-[820px] space-y-4 text-[var(--doc-text)]">
      <h1 className="text-[21px] font-semibold">
        Transfers
        {waiting.length > 0 ? <span className="font-medium tabular-nums text-[var(--doc-muted)]"> {waiting.length}</span> : null}
      </h1>

      {accepted ? (
        <section role="status" className={`${styles.card} flex items-center gap-3 p-4 sm:px-6`}>
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--doc-success-bg)] text-[var(--doc-success-text)]">
            <Check className="size-5" />
          </span>
          <p className="min-w-0 flex-1 text-pretty text-[14px] leading-5">
            <span className="font-semibold">{accepted.patientName}</span> is now your Spark.
          </p>
          {joined ? (
            <Link
              href={patientPath(joined.id, 'prescription')}
              className="-my-2 inline-flex min-h-[44px] shrink-0 items-center gap-0.5 text-[13px] font-semibold text-[var(--doc-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
            >
              Open plan
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          ) : null}
        </section>
      ) : null}

      {loading ? (
        <div className={`${styles.card} animate-pulse space-y-3 p-4 sm:p-6`} aria-busy="true" aria-label="Loading transfers">
          <div className="h-5 w-40 rounded bg-slate-200/80" />
          <div className="h-16 rounded-xl bg-shell-hover" />
        </div>
      ) : error ? (
        <section role="alert" className={`${styles.card} p-4 sm:p-6`}>
          <p className="text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p>
          <button type="button" onClick={onRetry} className={`${styles.secondaryBtn} mt-3 min-h-[40px]`}>
            Try again
          </button>
        </section>
      ) : waiting.length === 0 ? (
        <section className={`${styles.card} px-4 py-8 text-center`}>
          <span aria-hidden className="mx-auto flex size-12 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]">
            <ArrowLeftRight className="size-[22px]" />
          </span>
          <p className="mt-3 text-[16px] font-semibold">No requests waiting</p>
          <p className="mx-auto mt-0.5 max-w-[300px] text-pretty text-[13px] leading-5 text-[var(--doc-muted)]">
            Sparks ask for you with your DocID. Their requests appear here.
          </p>
          {referralCode ? (
            <p className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-[10px] border border-[var(--doc-border)] px-3.5 text-[13px] text-[var(--doc-muted)]">
              DocID <span className="font-semibold tracking-wide text-[var(--doc-text)]">{referralCode}</span>
              <CopyButton text={referralCode} label="DocID" iconSize={15} />
            </p>
          ) : null}
        </section>
      ) : (
        <ul aria-label="Requests" className={`${styles.card} divide-y divide-[var(--doc-border)] px-4 sm:px-6`}>
          {waiting.map((request) => {
            const mine = busy?.id === request.id;
            return (
              <li key={request.id} className="gap-x-6 py-4 sm:flex sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[13px] font-semibold text-[var(--doc-primary)]"
                  >
                    {initials(request.patientName)}
                  </span>
                  <div className="min-w-0 text-[13px] leading-5 text-[var(--doc-muted)]">
                    <h2 className="break-words text-[15px] font-semibold text-[var(--doc-text)]">{request.patientName}</h2>
                    <p className="text-[var(--doc-text)]">
                      {request.source === 'change' ? 'Wants to move to you from another doctor' : 'Wants you as their doctor'}
                    </p>
                    <p className="break-words">{request.patientEmail}</p>
                    <p className={invitationState(request.expiresAt) === 'waiting' ? '' : 'font-medium text-[var(--doc-warning-text)]'}>
                      Answer by {dayOf(request.expiresAt)}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
                  <button
                    type="button"
                    disabled={busy !== null}
                    aria-label={`Accept ${request.patientName}`}
                    onClick={() => void answer(request, true)}
                    className={`${styles.primaryBtn} min-h-[44px] justify-center max-sm:flex-1`}
                  >
                    <Check aria-hidden className="size-4" />
                    {mine && busy.accept ? 'Accepting…' : 'Accept'}
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    aria-label={`Decline ${request.patientName}`}
                    onClick={() => setDeclining(request)}
                    className={`${styles.secondaryBtn} min-h-[44px] max-sm:flex-1`}
                  >
                    <X aria-hidden className="size-4" />
                    Decline
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {declining ? (
        <AdminDialog
          title={`Decline ${declining.patientName}?`}
          description={
            declining.source === 'change'
              ? 'They stay with the doctor they have now. They can ask you again later.'
              : 'They will not be linked to you. They can ask you again later.'
          }
          busy={busy !== null}
          onClose={() => setDeclining(null)}
        >
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy !== null} onClick={() => setDeclining(null)} className={`${styles.secondaryBtn} min-h-[44px] max-sm:flex-1`}>
              Keep request
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void answer(declining, false)}
              className={`${styles.primaryBtn} min-h-[44px] justify-center max-sm:flex-1`}
            >
              {busy ? 'Declining…' : 'Decline'}
            </button>
          </div>
        </AdminDialog>
      ) : null}
    </div>
  );
}
