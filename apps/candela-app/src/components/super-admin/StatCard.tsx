import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import styles from '@/components/doctor/DoctorDashboard.module.css';

export function StatCard({
  label,
  value,
  note,
  icon: Icon,
  href,
}: {
  label: string;
  value: number | string;
  note?: string;
  icon?: LucideIcon;
  href?: string;
}) {
  const content = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-[13px] font-medium text-[var(--doc-muted)]">{label}</span>
        {Icon ? <Icon className="size-[18px] shrink-0 text-[var(--doc-primary)]" strokeWidth={1.9} /> : null}
      </span>
      <span className="mt-2 block text-[28px] font-semibold leading-tight max-sm:text-[22px]">{value}</span>
      {note ? <span className="mt-1 block text-[12px] text-[var(--doc-muted)]">{note}</span> : null}
    </>
  );
  return href ? (
    <Link href={href} className={styles.metricCard}>
      {content}
    </Link>
  ) : (
    <div className={`${styles.card} px-5 py-[18px] max-sm:p-3.5`}>{content}</div>
  );
}
