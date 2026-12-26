'use client';

import { FormEvent, useState } from 'react';
import { FIELD } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';

/** Asked before names and contact details are shown. The server records the reason. */
export function ReasonForm({
  title,
  description,
  reasons,
  action,
  onSubmit,
}: {
  title: string;
  description: string;
  reasons: readonly string[];
  action: string;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const [choice, setChoice] = useState(reasons[0]);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(choice || other.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not load this. Please try again.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${styles.card} max-w-[560px] p-5 sm:p-6`}>
      <h2 className="text-[16px] font-semibold">{title}</h2>
      <p className="mt-1 text-pretty text-[13px] leading-[21px] text-[var(--doc-muted)]">{description}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <select aria-label="Reason" value={choice} onChange={(event) => setChoice(event.target.value)} className={FIELD}>
          {reasons.map((reason) => (
            <option key={reason}>{reason}</option>
          ))}
          <option value="">Something else</option>
        </select>
        {choice === '' ? (
          <input
            aria-label="Your reason"
            required
            minLength={3}
            maxLength={200}
            value={other}
            onChange={(event) => setOther(event.target.value)}
            placeholder="Your reason"
            className={`${FIELD} min-w-0 flex-1`}
          />
        ) : null}
        <button type="submit" disabled={busy} className={styles.primaryBtn}>
          {busy ? 'Loading…' : action}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[13px] text-[var(--doc-error-text)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}
