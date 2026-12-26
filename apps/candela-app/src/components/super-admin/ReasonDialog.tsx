'use client';

import { FormEvent, useState, type ReactNode } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { DANGER_BTN, FIELD } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { messageOf } from './Loaded';

/** Confirms a change that needs a reason. The server records the reason. */
export function ReasonDialog({
  title,
  description,
  note = 'The reason is saved in the audit log.',
  action,
  danger = false,
  initialReason = '',
  onClose,
  onSubmit,
}: {
  title: string;
  description: ReactNode;
  note?: string;
  action: string;
  danger?: boolean;
  initialReason?: string;
  onClose: () => void;
  /** Throw to keep the window open and show the message. */
  onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState(initialReason);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(reason.trim());
    } catch (err) {
      setError(messageOf(err, 'We could not change this. Please try again.'));
      setBusy(false);
    }
  }

  return (
    <AdminDialog title={title} description={description} busy={busy} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="block text-[13px] font-semibold">
          Reason
          <input
            required
            minLength={3}
            maxLength={200}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className={`${FIELD} mt-1.5 w-full font-normal`}
          />
        </label>
        <p className="mt-2 text-[13px] leading-[21px] text-[var(--doc-muted)]">{note}</p>
        {error ? (
          <p role="alert" className="mt-2 text-[13px] text-[var(--doc-error-text)]">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={styles.secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={danger ? DANGER_BTN : styles.primaryBtn}>
            {busy ? 'Saving…' : action}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
