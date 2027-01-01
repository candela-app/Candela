'use client';

import type { ReactNode } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';

export const DANGER_BTN = `${styles.secondaryBtn} !border-[var(--doc-error-border)] !text-[var(--doc-error-text)] hover:!bg-[var(--doc-error-bg)]`;
export const FIELD =
  'min-h-[40px] rounded-[10px] border border-[var(--doc-border-strong)] bg-white px-[13px] text-[13px] text-[var(--doc-text)] outline-none focus:border-[var(--doc-primary)] focus:ring-2 focus:ring-[var(--doc-primary-border)]';
export const TABLE_HEAD =
  'border-b border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] text-[12px] text-[var(--doc-muted)]';

const TONES = {
  success: 'border-[var(--doc-success-border)] bg-[var(--doc-success-bg)] text-[var(--doc-success-text)]',
  warning: 'border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] text-[var(--doc-warning-text)]',
  error: 'border-[var(--doc-error-border)] bg-[var(--doc-error-bg)] text-[var(--doc-error-text)]',
  primary: 'border-[var(--doc-primary-border)] bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]',
  neutral: 'border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] text-[var(--doc-muted)]',
};

export function Badge({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export function EmptyCard({ children }: { children: ReactNode }) {
  return <div className={`${styles.card} p-10 text-center text-[13px] text-[var(--doc-muted)]`}>{children}</div>;
}

export function FilterTabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-fit max-w-full overflow-x-auto rounded-xl border border-[var(--doc-border)] bg-white p-1 max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold transition focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] ${
            value === option.value
              ? 'bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]'
              : 'text-[var(--doc-muted)] hover:text-[var(--doc-text)]'
          }`}
        >
          {option.label}
          {option.count === undefined ? null : <span className="ml-1 font-medium tabular-nums">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** A round button with only an icon. */
export const ICON_BUTTON =
  'flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--doc-border)] bg-white text-[var(--doc-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--doc-primary)]';

export function PageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-balance text-[21px] font-semibold">{title}</h1>
        <p className="mt-0.5 text-pretty text-[13px] text-[var(--doc-muted)]">{description}</p>
      </div>
      {action}
    </div>
  );
}
