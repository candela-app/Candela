'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import glass from '@/components/doctor/GlassPanel.module.css';
import { Flames, GlassLight, flamePicture } from '@/components/doctor/SparkFlames';

export function OverviewCard({ title, total, link, children }: { title: string; total?: number; link?: { label: string; name: string; href: string }; children: ReactNode }) {
  return (
    <section className={`${styles.card} min-w-0 px-4 pb-3 pt-2 sm:px-6 sm:pb-5 sm:pt-4`}>
      <div className="flex min-h-[40px] items-center justify-between gap-2">
        <h2 className="text-[16px] font-semibold">
          {title}
          {total ? <span className="ml-2 font-medium tabular-nums text-[var(--doc-muted)]">{total}</span> : null}
        </h2>
        {link ? (
          <Link
            href={link.href}
            aria-label={link.name}
            className="-mr-2 flex min-h-[40px] shrink-0 items-center rounded-lg px-2 text-[13px] font-semibold text-[var(--doc-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

const PANE = `${glass.pane} flex min-h-[56px] min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`;

/** One more number in the panel. */
export function NumberPane({ href, value, label, note }: { href: string; value: number; label: string; note?: string }) {
  return (
    <Link href={href} className={PANE}>
      <span className="text-[24px] font-semibold leading-8 tabular-nums">{value}</span>
      <span className="min-w-0 flex-1 text-[13px] leading-4">
        <span className="block font-semibold">{label}</span>
        {note ? <span className="block text-[12px] text-[#f3d28c]">{note}</span> : null}
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0" />
    </Link>
  );
}

/** What people do most often from this page. */
export function ActionPane({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${PANE} cursor-pointer justify-center text-[14px] font-semibold`}>
      {icon}
      {label}
    </button>
  );
}

/** The navy glass panel: a flame for each Spark, lit when they practised this week. Panes go below it. */
export function SparksPanel({
  label,
  total,
  practised,
  href,
  children,
}: {
  label: string;
  total: number;
  /** Null until it is known. */
  practised: number | null;
  href: string;
  children: ReactNode;
}) {
  const picture = flamePicture(total, practised);
  return (
    <section aria-label={label} className={glass.panel}>
      <GlassLight picture={picture} />
      <Link
        href={href}
        className="flex h-[148px] items-center gap-3 pl-5 pr-3 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
      >
        <span className="shrink-0 whitespace-nowrap">
          <span className={`block font-semibold leading-[64px] tabular-nums ${total > 999 ? 'text-[44px]' : 'text-[60px]'}`}>{total}</span>
          <span className="block text-[15px] font-semibold leading-5">Total Sparks</span>
          <span className="mt-0.5 block min-h-[18px] text-[13px] leading-[18px] text-[#f3d28c]">
            {practised === null || total === 0 ? '' : `${practised} practised this week`}
          </span>
        </span>
        <Flames picture={picture} />
      </Link>
      <div className="flex gap-2 px-2 pb-2">{children}</div>
    </section>
  );
}

/** A number of people who need something, what it is, and the way to them. */
export function CareRow({ count, label, help, href, onOpen }: { count: number; label: string; help: string; href?: string; onOpen?: () => void }) {
  const content = (
    <>
      <span className="flex h-9 min-w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--doc-warning-bg)] px-1.5 text-[15px] font-semibold tabular-nums text-[var(--doc-warning-text)]">
        {count}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium leading-5">{label}</span>
        <span className="block text-[12px] leading-4 text-[var(--doc-muted)] max-sm:hidden">{help}</span>
      </span>
      {href || onOpen ? <ChevronRight aria-hidden className="-ml-1 size-[18px] shrink-0 text-[var(--doc-muted)]" /> : null}
    </>
  );
  const row = 'flex min-h-[52px] w-full items-center gap-3 py-2 text-left';
  if (href) {
    return (
      <Link href={href} className={`${styles.rowLink} ${row}`}>
        {content}
      </Link>
    );
  }
  return onOpen ? (
    <button type="button" onClick={onOpen} className={`${styles.rowLink} ${row} cursor-pointer`}>
      {content}
    </button>
  ) : (
    <div className={row}>{content}</div>
  );
}
