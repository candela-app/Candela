'use client';

import { useState } from 'react';
import type { PatientPlanChange, SessionUser } from '@candela/shared';
import { doctorDisplayName } from '@/components/admin/admin-types';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ChangeRow } from '@/components/doctor/DoctorPatientAssignments';
import { DocIdRequestCard } from '@/components/docid/DocIdRequestCard';
import { Loaded } from '@/components/super-admin/Loaded';
import { CopyButton } from '@/components/ui/CopyButton';
import { CARD, CardTitle, PatientPageFrame, longDate } from './PatientUi';

export function MyDoctor({ session }: { session: SessionUser }) {
  const [requestOpen, setRequestOpen] = useState(false);
  const patient = session.patient;
  const linked = Boolean(patient?.doctorId && patient?.referralCode);
  const pending = Boolean(patient?.pendingDocIdRequest);
  const selfSignup = patient?.origin === 'self_signup';
  const help = pending
    ? 'A DocID request is waiting. Open it to confirm, resend, or cancel.'
    : linked
      ? "Enter another doctor's DocID. That doctor confirms the change."
      : selfSignup
        ? "Enter a doctor's DocID to ask to join their clinic."
        : 'Ask an administrator to transfer you to a doctor.';
  const action = pending ? 'Review request' : linked ? 'Request a change' : selfSignup ? 'Link to a doctor' : null;

  return (
    <PatientPageFrame title="My doctor" description="The doctor who sets your plan, and what they changed.">
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className={CARD}>
          <CardTitle>Your doctor</CardTitle>
          <p className="mt-3 text-[18px] font-semibold">
            {patient?.doctorName ? doctorDisplayName(patient.doctorName) : linked ? 'Your doctor' : 'No doctor linked'}
          </p>
          {session.organization ? (
            <p className="text-[13px] text-[var(--doc-muted)]">{session.organization.name}</p>
          ) : null}
          {patient?.referralCode ? (
            <p className="mt-3 flex items-center gap-2 text-[13px] text-[var(--doc-muted)]">
              DocID
              <span className="font-mono text-[15px] font-semibold text-[var(--doc-text)]">{patient.referralCode}</span>
              <CopyButton text={patient.referralCode} label="DocID" iconSize={13} />
            </p>
          ) : null}
        </section>

        <section className={CARD}>
          <CardTitle>{linked ? 'Change doctor' : 'Link to a doctor'}</CardTitle>
          <p className="mt-3 text-pretty text-[13px] leading-[21px] text-[var(--doc-muted)]">{help}</p>
          {action && !requestOpen ? (
            <button type="button" onClick={() => setRequestOpen(true)} className={`${styles.secondaryBtn} mt-4`}>
              {action}
            </button>
          ) : null}
          {requestOpen ? <DocIdRequestCard embedded /> : null}
        </section>
      </div>

      <section className={CARD}>
        <CardTitle>Changes to your plan</CardTitle>
        <div className="mt-3">
          <Loaded<PatientPlanChange[]> path="/api/me/plan-changes">
            {(changes) =>
              changes.length === 0 ? (
                <p className="text-[13px] text-[var(--doc-muted)]">No changes yet.</p>
              ) : (
                <ol className="divide-y divide-[var(--doc-border)]">
                  {changes.map((entry) => (
                    <li key={entry.changedAt} className="py-4 first:pt-1 last:pb-0">
                      <h3 className="text-[14px] font-semibold">
                        {longDate(entry.changedAt)}
                        {entry.isFirst ? <span className="font-normal text-[var(--doc-muted)]"> · first plan</span> : null}
                      </h3>
                      <ul className="mt-3 grid gap-3 lg:grid-cols-2">
                        {entry.changes.map((change) => (
                          <ChangeRow key={change.moduleId} change={change} />
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              )
            }
          </Loaded>
        </div>
      </section>
    </PatientPageFrame>
  );
}
