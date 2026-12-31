'use client';

import { useState } from 'react';
import {
  insightPresetRange,
  resolveStrictLocalPeriod,
  type InsightPreset,
  type StrictLocalPeriod,
} from '@candela/shared';

export type AnalyticsRangeChoice = InsightPreset | 'custom';

interface DoctorPeriodControlsProps {
  choice: AnalyticsRangeChoice;
  period: StrictLocalPeriod;
  onChange: (nextChoice: AnalyticsRangeChoice, nextPeriod: StrictLocalPeriod) => void;
  tone?: 'doctor' | 'patient';
}

const PRESETS: Array<{ id: InsightPreset; label: string }> = [
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: '90d', label: '90 days' },
];

export function formatLocalDayLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function DoctorPeriodControls({
  choice,
  period,
  onChange,
  tone = 'doctor',
}: DoctorPeriodControlsProps) {
  const [customOpen, setCustomOpen] = useState(choice === 'custom');
  const [draftFrom, setDraftFrom] = useState(period.from);
  const [draftTo, setDraftTo] = useState(period.to);
  const [customError, setCustomError] = useState('');
  const primaryButtonClass = tone === 'patient'
    ? 'border-brand bg-brand'
    : 'border-[var(--doc-primary,#2c3e5c)] bg-[var(--doc-primary,#2c3e5c)]';

  function handlePreset(preset: InsightPreset) {
    setCustomOpen(false);
    setCustomError('');
    const range = insightPresetRange(preset, new Date().toISOString(), period.timeZone);
    const next = resolveStrictLocalPeriod({
      from: range.from,
      to: range.to,
      timeZone: period.timeZone,
    });
    setDraftFrom(next.from);
    setDraftTo(next.to);
    onChange(preset, next);
  }

  function handleOpenCustom() {
    setCustomError('');
    setDraftFrom(period.from);
    setDraftTo(period.to);
    setCustomOpen((open) => !open);
  }

  function handleApplyCustom() {
    setCustomError('');
    try {
      const next = resolveStrictLocalPeriod({
        from: draftFrom,
        to: draftTo,
        timeZone: period.timeZone,
      });
      onChange('custom', next);
      setCustomOpen(false);
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : 'Enter a valid date range.');
    }
  }

  return (
    <div className={`${customOpen ? 'w-full' : 'w-auto'} space-y-3 sm:w-auto`}>
      <div className="flex items-center justify-end gap-3">
        <select
          value={choice === 'custom' || customOpen ? 'custom' : choice}
          onChange={(event) => {
            const value = event.target.value;
            if (value === 'custom') handleOpenCustom();
            else handlePreset(value as InsightPreset);
          }}
          aria-label="Date range"
          className="min-h-[40px] max-w-[132px] rounded-[11px] border border-shell-border bg-white px-2.5 py-2 text-[12px] font-semibold text-shell-text sm:hidden"
        >
          {PRESETS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          <option value="custom">Custom</option>
        </select>
        <div className="hidden flex-wrap justify-end gap-2 sm:flex" role="group" aria-label="Date range">
          {PRESETS.map((item) => {
            const active = choice === item.id && !customOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handlePreset(item.id)}
                className={`min-h-[40px] cursor-pointer rounded-[11px] border px-3 py-1.5 text-[13px] font-semibold transition ${
                  active
                    ? `${primaryButtonClass} text-white`
                    : 'border-shell-border bg-white text-shell-text hover:bg-shell-subtle'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleOpenCustom}
            aria-expanded={customOpen}
            className={`min-h-[40px] cursor-pointer rounded-[11px] border px-3 py-1.5 text-[13px] font-semibold transition ${
              choice === 'custom' || customOpen
                ? `${primaryButtonClass} text-white`
                : 'border-shell-border bg-white text-shell-text hover:bg-shell-subtle'
            }`}
          >
            Custom
          </button>
        </div>
      </div>

      {customOpen ? (
        <div className="flex flex-wrap items-end justify-end gap-3 rounded-[11px] border border-shell-border bg-gray-50/70 p-3">
          <label className="flex min-w-0 flex-col gap-1 max-sm:flex-1 text-[12px] font-semibold text-shell-muted">
            From
            <input
              type="date"
              value={draftFrom}
              onChange={(e) => setDraftFrom(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-[10px] border border-shell-border bg-white px-3 py-1.5 max-sm:px-2 text-[13px] text-shell-text"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 max-sm:flex-1 text-[12px] font-semibold text-shell-muted">
            To
            <input
              type="date"
              value={draftTo}
              onChange={(e) => setDraftTo(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-[10px] border border-shell-border bg-white px-3 py-1.5 max-sm:px-2 text-[13px] text-shell-text"
            />
          </label>
          <button
            type="button"
            onClick={handleApplyCustom}
            disabled={!draftFrom || !draftTo}
            className={`cursor-pointer rounded-[10px] ${tone === 'patient' ? 'bg-brand hover:bg-brand-hover' : 'bg-[var(--doc-primary,#2c3e5c)] hover:opacity-95'} min-h-[40px] px-3.5 py-2 text-[13px] font-semibold text-white max-sm:w-full transition disabled:cursor-not-allowed disabled:opacity-50`}
          >
            Apply
          </button>
          {customError ? (
            <p className="w-full text-[12px] font-medium text-red-600">{customError}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
