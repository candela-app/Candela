'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Skeleton } from '@/components/common/Skeleton';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api } from '@/lib/api';

export const messageOf = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/** Loads one address, and shows a placeholder or a retry message until the data is there. */
export function Loaded<T>({
  path,
  children,
}: {
  path: string;
  children: (data: T, reload: () => Promise<void>) => ReactNode;
}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const load = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    try {
      const next = await api<T>(path);
      if (request !== latest.current) return;
      setData(next);
      setError('');
    } catch (err) {
      if (request === latest.current) setError(messageOf(err, 'We could not load this. Please try again.'));
    }
  }, [path]);

  useEffect(() => {
    void load();
    return () => {
      latest.current += 1;
    };
  }, [load]);

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--doc-error-border)] bg-[var(--doc-error-bg)] px-4 py-3"
      >
        <p className="text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p>
        <button type="button" onClick={() => void load()} className={styles.secondaryBtn}>
          Try again
        </button>
      </div>
    );
  }
  if (data === null) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  return <>{children(data, load)}</>;
}
