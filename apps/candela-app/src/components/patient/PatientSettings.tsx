'use client';

import { resolvedTimeZone, type PracticeReminders, type SetPracticeReminders } from '@candela/shared';
import { useState } from 'react';
import { SlideSwitch } from '@/components/common/SlideSwitch';
import { Loaded } from '@/components/super-admin/Loaded';
import { api } from '@/lib/api';
import { CARD, PatientPageFrame } from './PatientUi';

const PATH = '/api/me/reminders';

export function PatientSettings() {
  return (
    <PatientPageFrame title="Settings" description="Choose how Kandela helps you keep practising.">
      <Loaded<PracticeReminders> form path={PATH}>{(saved) => <Reminders saved={saved.on} />}</Loaded>
    </PatientPageFrame>
  );
}

function Reminders({ saved }: { saved: boolean }) {
  const [on, setOn] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function change(next: boolean) {
    setOn(next);
    setSaving(true);
    setError('');
    const body: SetPracticeReminders = { on: next, timeZone: resolvedTimeZone() };
    try {
      await api<PracticeReminders>(PATH, { method: 'PUT', body: JSON.stringify(body) });
    } catch {
      setOn(!next);
      setError('We could not save your choice. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={CARD}>
      <div className="flex items-center justify-between gap-5">
        <div>
          <h2 id="reminders" className="text-[16px] font-semibold">
            Practice reminders
          </h2>
          <p id="reminders-help" className="mt-1 max-w-[60ch] text-pretty text-[13px] leading-[21px] text-[var(--doc-muted)]">
            We email you in the evening when you have not practised for two days, at most twice a week.
          </p>
        </div>
        <SlideSwitch on={on} disabled={saving} onChange={(next) => void change(next)} labelledBy="reminders" describedBy="reminders-help" />
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-[var(--doc-error-text)]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
