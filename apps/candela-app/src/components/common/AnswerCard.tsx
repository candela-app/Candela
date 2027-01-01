import type { ReactNode } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';

/** A card that opens with its answer in large type. The graph or list below explains it. */
export function AnswerCard({ topic, answer, className = '', children }: { topic: string; answer: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={topic} className={`${styles.card} min-w-0 p-4 sm:p-6 ${className}`}>
      <p className="text-[13px] font-medium text-[var(--doc-muted)]">{topic}</p>
      <h2 className="mt-0.5 text-pretty text-[19px] font-semibold leading-6">{answer}</h2>
      {children}
    </section>
  );
}

export function ShowAll({ all, count, onToggle }: { all: boolean; count: number; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={all}
      onClick={onToggle}
      className="-mb-2 mt-2 min-h-[44px] w-full cursor-pointer text-[13px] font-semibold text-[var(--doc-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
    >
      {all ? 'Show fewer' : `Show all ${count}`}
    </button>
  );
}
