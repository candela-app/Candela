'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { initials } from '@/components/admin/admin-types';
import { PageHeading } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';

/** The title of a page. On a phone it stands alone, next to its button. */
export function ScreenHeading(props: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="relative max-sm:[&_h1+p]:hidden">
      <PageHeading {...props} />
    </div>
  );
}

export function Rows({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul aria-label={label} className={`${styles.card} divide-y divide-[var(--doc-border)] overflow-hidden`}>
      {children}
    </ul>
  );
}

const ROW = 'flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-left sm:px-5';
const PRESS =
  'group cursor-pointer transition-colors hover:bg-[var(--doc-surface-subtle)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--doc-primary)]';

/** One line of a list: a name, one quiet line, and at most one thing on the right. The rest opens with a tap. */
export function Row({
  title,
  line,
  end,
  lead,
  href,
  onOpen,
}: {
  title: ReactNode;
  line?: ReactNode;
  end?: ReactNode;
  lead?: ReactNode;
  href?: string;
  onOpen?: () => void;
}) {
  const content = (
    <>
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[14px] font-semibold leading-5">{title}</span>
        {line ? <span className="mt-0.5 block break-words text-[12px] leading-4 text-[var(--doc-muted)]">{line}</span> : null}
      </span>
      {end}
      {href || onOpen ? (
        <ChevronRight
          aria-hidden
          className="-ml-1 size-[18px] shrink-0 text-[var(--doc-muted-soft)] group-hover:text-[var(--doc-primary)]"
        />
      ) : null}
    </>
  );
  if (href) {
    return (
      <Link href={href} className={`${ROW} ${PRESS}`}>
        {content}
      </Link>
    );
  }
  return onOpen ? (
    <button type="button" aria-haspopup="dialog" onClick={onOpen} className={`${ROW} ${PRESS}`}>
      {content}
    </button>
  ) : (
    <div className={ROW}>{content}</div>
  );
}

export function Initials({ name, quiet = false }: { name: string; quiet?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-9 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${
        quiet ? 'bg-[var(--doc-surface-hover)] text-[var(--doc-muted)]' : 'bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]'
      }`}
    >
      {initials(name)}
    </span>
  );
}

/** An email address or a phone number that opens the right app. */
export function ContactLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} className="break-all text-[var(--doc-primary)] hover:underline">
      {children}
    </a>
  );
}

/** Names with their values, such as in a dialog. Empty values are left out. */
export function Facts({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="divide-y divide-[var(--doc-border)] text-[13px] leading-5">
      {items.map(([label, value]) =>
        value ? (
          <div key={label} className="flex justify-between gap-5 py-2.5">
            <dt className="shrink-0 text-[var(--doc-muted)]">{label}</dt>
            <dd className="min-w-0 break-words text-right font-semibold">{value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

/** Counts as bars of one colour, largest first. */
export function CountBars({ rows }: { rows: Array<{ id: string; label: string; value: number }> }) {
  const top = Math.max(1, ...rows.map(({ value }) => value));
  return (
    <ul className="mt-3 space-y-3">
      {rows.map(({ id, label, value }) => (
        <li key={id}>
          <div className="flex items-baseline justify-between gap-3 text-[14px]">
            <span className="min-w-0 break-words">{label}</span>
            <span className="shrink-0 text-[13px] font-semibold tabular-nums">{value}</span>
          </div>
          <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--doc-primary-soft)]">
            <div className="h-full rounded-full bg-[var(--doc-primary)]" style={{ width: `${(value / top) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
