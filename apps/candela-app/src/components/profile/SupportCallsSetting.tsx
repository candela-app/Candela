'use client';

import type { SupportCallsSetting as Setting } from '@candela/shared';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const PATH = '/api/me/consent/support-calls';

export function SupportCallsSetting() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api<Setting>(PATH).then(
      (setting) => {
        if (!cancelled) setAllowed(setting.allowed);
      },
      () => {
        if (!cancelled) setError('We could not load this setting. Please try again later.');
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  async function change(next: boolean) {
    setSaving(true);
    setError('');
    try {
      setAllowed((await api<Setting>(PATH, { method: 'PUT', body: JSON.stringify({ allowed: next }) })).allowed);
    } catch {
      setError('We could not save your choice. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-[13px] border border-shell-border bg-white p-[21px] shadow-[0_12px_32px_-14px_rgba(15,23,42,0.35)] max-sm:p-4 max-sm:shadow-none">
      <h2 className="text-[16px] font-semibold text-shell-text">Support calls</h2>
      <label className="mt-[8px] flex cursor-pointer items-start gap-[13px] text-[13px] leading-[21px] text-shell-muted">
        <input
          type="checkbox"
          checked={allowed ?? false}
          disabled={allowed === null || saving}
          onChange={(event) => void change(event.target.checked)}
          className="mt-[3px] size-4 shrink-0 accent-brand"
        />
        Kandela may call me, or my parent or guardian, about using the app. You can turn this off at any time.
      </label>
      {error ? (
        <p role="alert" className="mt-[8px] text-[13px] text-red-700">
          {error}
        </p>
      ) : null}
    </section>
  );
}
