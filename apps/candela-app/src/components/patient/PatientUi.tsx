'use client';

import type { ReactNode } from 'react';
import { PageHeading } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';

export const CARD = `${styles.card} p-5 sm:p-6`;
export const LINK_BTN =
  'cursor-pointer rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-[var(--doc-primary)] transition hover:bg-[var(--doc-primary-soft)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]';

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Saved game time, such as "12 min". Under a minute stays in seconds. */
export function practiceTime(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export const longDate = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** A date without a time, such as "2026-12-26". */
export const dayName = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export function PatientPageFrame({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className={styles.mainContainer}>
      <PageHeading title={title} description={description} action={action} />
      {children}
    </main>
  );
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
      <h2 className="text-[16px] font-semibold">{children}</h2>
      {action}
    </div>
  );
}
