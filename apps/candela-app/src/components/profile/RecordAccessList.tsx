'use client';

import {
  RECORD_ACCESS_AREA_LABELS,
  groupRecordAccessByDay,
  localDayKey,
  type RecordAccessItem,
} from '@candela/shared';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const FIRST_SHOWN = 8;
const REFRESH_MS = 10_000;

function formatTime(at: string): string {
  return new Date(at).toLocaleTimeString('en-IN', { timeStyle: 'short' });
}

function formatDay(day: string): string {
  const now = new Date();
  if (day === localDayKey(now)) return 'Today';
  if (day === localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  return new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

export function RecordAccessList() {
  const [items, setItems] = useState<RecordAccessItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let loading = false;
    async function load() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const list = await api<RecordAccessItem[]>('/api/me/record-access');
        if (cancelled) return;
        setItems(list);
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);

  return (
    <section
      aria-labelledby="record-access-title"
      className="rounded-[13px] border border-shell-border bg-white p-[21px] shadow-[0_12px_32px_-14px_rgba(15,23,42,0.35)] max-sm:p-4 max-sm:shadow-none"
    >
      <h2 id="record-access-title" className="text-[16px] font-semibold text-shell-text">
        Who opened your record
      </h2>
      <p className="mt-[5px] text-[13px] leading-[21px] text-shell-muted">
        Each time a doctor opens your information, it is listed here, newest first.
      </p>
      {failed && !items ? (
        <p role="alert" className="mt-[13px] text-[13px] text-red-700">
          We could not load this list. Please try again later.
        </p>
      ) : !items ? (
        <p className="mt-[13px] text-[13px] text-shell-muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="mt-[13px] text-[13px] text-shell-muted">No doctor has opened your record since we started this list.</p>
      ) : (
        <>
          {groupRecordAccessByDay(showAll ? items : items.slice(0, FIRST_SHOWN)).map(({ day, items: visits }) => (
            <div key={day} className="mt-[21px]">
              <h3 className="text-[13px] font-semibold text-shell-muted">{formatDay(day)}</h3>
              <ul className="mt-[5px] divide-y divide-shell-border">
                {visits.map((visit) => (
                  <li key={visit.id} className="flex items-center justify-between gap-[13px] py-[10px]">
                    <div className="min-w-0">
                      <p className="break-words text-[13px] font-semibold text-shell-text">{visit.viewerName}</p>
                      <p className="mt-[2px] text-[13px] text-shell-muted">{RECORD_ACCESS_AREA_LABELS[visit.area]}</p>
                    </div>
                    <time dateTime={visit.at} className="shrink-0 text-[13px] tabular-nums text-shell-muted">
                      {formatTime(visit.at)}
                    </time>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!showAll && items.length > FIRST_SHOWN ? (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="mt-[13px] cursor-pointer text-[13px] font-semibold text-brand hover:underline"
            >
              Show {items.length - FIRST_SHOWN} more
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
