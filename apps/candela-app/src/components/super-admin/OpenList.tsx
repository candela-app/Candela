'use client';

import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Skeleton } from '@/components/common/Skeleton';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { useStaffAccess } from '@/lib/use-staff-access';
import { messageOf } from './Loaded';
import { ReasonForm } from './ReasonForm';

/** A list with names. Super Admin gives a reason first. For an employee it opens at once, and the server records it. */
export function OpenList(props: ComponentProps<typeof ReasonForm>) {
  return useStaffAccess().isSuperAdmin ? <ReasonForm {...props} /> : <OpenAtOnce onSubmit={props.onSubmit} />;
}

function OpenAtOnce({ onSubmit }: Pick<ComponentProps<typeof ReasonForm>, 'onSubmit'>) {
  const [error, setError] = useState('');
  const started = useRef(false);

  async function open() {
    setError('');
    try {
      await onSubmit('');
    } catch (err) {
      setError(messageOf(err, 'We could not load this. Please try again.'));
    }
  }

  useEffect(() => {
    // Each opening is recorded, so it must be asked for only once.
    if (started.current) return;
    started.current = true;
    void open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!error) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  return (
    <div className={`${styles.card} flex flex-wrap items-center justify-between gap-3 p-4`}>
      <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">
        {error}
      </p>
      <button type="button" onClick={() => void open()} className={styles.secondaryBtn}>
        Try again
      </button>
    </div>
  );
}
