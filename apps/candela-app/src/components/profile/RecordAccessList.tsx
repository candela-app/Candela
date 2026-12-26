'use client';

import { RECORD_ACCESS_AREA_LABELS, type RecordAccessItem } from '@candela/shared';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

function formatWhen(at: string): string {
  return new Date(at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function RecordAccessList() {
  const [items, setItems] = useState<RecordAccessItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<RecordAccessItem[]>('/api/me/record-access').then(
      (list) => {
        if (!cancelled) setItems(list);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section
      aria-labelledby="record-access-title"
      className="rounded-[13px] border border-gray-100 bg-white p-[21px] shadow-[0_12px_32px_-14px_rgba(15,23,42,0.35)]"
    >
      <h2 id="record-access-title" className="text-[16px] font-semibold text-gray-900">
        Who opened your record
      </h2>
      <p className="mt-[5px] text-[13px] leading-[21px] text-gray-600">
        The most recent times a doctor opened your information.
      </p>
      {failed ? (
        <p role="alert" className="mt-[13px] text-[13px] text-red-700">
          We could not load this list. Please try again later.
        </p>
      ) : !items ? (
        <p className="mt-[13px] text-[13px] text-gray-600">Loading…</p>
      ) : items.length === 0 ? (
        <p className="mt-[13px] text-[13px] text-gray-600">No doctor has opened your record since we started this list.</p>
      ) : (
        <ul className="mt-[13px] max-h-[340px] divide-y divide-gray-100 overflow-y-auto">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-[13px] py-[10px] text-[13px]">
              <span className="text-gray-600">
                <span className="font-semibold text-gray-900">{item.viewerName}</span> ·{' '}
                {RECORD_ACCESS_AREA_LABELS[item.area]}
              </span>
              <time dateTime={item.at} className="text-gray-600">
                {formatWhen(item.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
