'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  TRUNCATED_HISTORY_NOTE,
  calendarDayKey,
  resolveStrictLocalPeriod,
  resolvedTimeZone,
} from '@candela/shared';
import { listPatientGameSessionOverview, type StoredGameSessionRecord } from '@/lib/api';
import { toStored } from '@/components/shared/SessionAnalyticsPanel';
import { SessionTimeline } from '@/components/shared/SessionTimeline';

const FIELD =
  'w-full min-w-0 rounded-[11px] border border-shell-border bg-white px-3 py-2 text-[13px] font-semibold text-shell-text';
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

type HistoryMonth = { year: number; month: number };

function monthPrefix(month: HistoryMonth): string {
  return `${month.year}-${String(month.month + 1).padStart(2, '0')}`;
}

function dayKey(month: HistoryMonth, day: number): string {
  return `${monthPrefix(month)}-${String(day).padStart(2, '0')}`;
}

function daysInMonth(month: HistoryMonth): number {
  return new Date(month.year, month.month + 1, 0).getDate();
}

function monthFromDayKey(key: string): HistoryMonth {
  const [year, month] = key.split('-').map(Number);
  return { year, month: (month || 1) - 1 };
}

function formatDayLabel(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  if (!year || !month || !day) return key;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function monthRange(month: HistoryMonth, timeZone: string) {
  const from = `${monthPrefix(month)}-01`;
  const to = dayKey(month, daysInMonth(month));
  return resolveStrictLocalPeriod({ from, to, timeZone });
}

export function DoctorPatientSessions({ patientId, patientName }: { patientId: string; patientName: string }) {
  const timeZone = useMemo(() => resolvedTimeZone(), []);
  const today = calendarDayKey(new Date().toISOString(), timeZone);
  const [historyMonth, setHistoryMonth] = useState<HistoryMonth>(() => monthFromDayKey(today));
  const [selectedDay, setSelectedDay] = useState(today);
  const [rows, setRows] = useState<StoredGameSessionRecord[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const period = useMemo(() => monthRange(historyMonth, timeZone), [historyMonth, timeZone]);
  const dayStripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    listPatientGameSessionOverview(patientId, {
      from: period.startInclusive,
      to: period.endExclusive,
    })
      .then((overview) => {
        if (cancelled) return;
        setRows(overview.sessions);
        setTruncated(overview.truncated);
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          setTruncated(false);
          setError('Could not load session history.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [patientId, period.startInclusive, period.endExclusive]);

  useEffect(() => {
    const strip = dayStripRef.current;
    if (!strip) return;
    const selected = strip.querySelector<HTMLElement>(`[data-history-day="${selectedDay}"]`);
    if (!selected) return;
    const stripRect = strip.getBoundingClientRect();
    const selectedRect = selected.getBoundingClientRect();
    strip.scrollTo({
      left: strip.scrollLeft + selectedRect.left - stripRect.left - (strip.clientWidth - selected.clientWidth) / 2,
      behavior: 'auto',
    });
  }, [historyMonth, selectedDay]);

  useEffect(() => {
    setHistoryMonth(monthFromDayKey(today));
    setSelectedDay(today);
  }, [patientId, today]);

  const sessions = useMemo(
    () =>
      rows
        .filter((row) => calendarDayKey(row.recordedAt, timeZone) === selectedDay)
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
        .map(toStored),
    [rows, selectedDay, timeZone],
  );
  const activityCounts = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((row) => {
      const day = calendarDayKey(row.recordedAt, timeZone);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    });
    return counts;
  }, [rows, timeZone]);
  const yearOptions = Array.from({ length: 21 }, (_, index) => new Date().getFullYear() - index);
  const monthDays = daysInMonth(historyMonth);

  function setMonth(next: HistoryMonth) {
    setHistoryMonth(next);
    const currentDay = Number(selectedDay.slice(8, 10)) || 1;
    setSelectedDay(dayKey(next, Math.min(currentDay, daysInMonth(next))));
  }

  return (
    <section aria-labelledby="doctor-session-history-title" className="min-w-0 space-y-5">
      <div>
        <h2 id="doctor-session-history-title" className="text-[18px] font-semibold text-shell-text">
          Session history
        </h2>
        <p className="mt-1 text-[13px] text-shell-muted">Review completed sessions for {patientName}.</p>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 sm:gap-3">
          <label className="col-start-1 flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-shell-muted sm:text-[12px]">
            Year
            <select
              value={String(historyMonth.year)}
              onChange={(event) => setMonth({ year: Number(event.target.value), month: historyMonth.month })}
              className={FIELD}
            >
              {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
          <p className="col-start-2 row-start-1 whitespace-nowrap text-center text-[11px] font-semibold text-shell-muted sm:text-[12px]">
            {formatDayLabel(selectedDay)}
          </p>
          <label className="col-start-3 row-start-1 flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-shell-muted sm:text-[12px]">
            Month
            <select
              value={String(historyMonth.month)}
              onChange={(event) => setMonth({ year: historyMonth.year, month: Number(event.target.value) })}
              className={FIELD}
            >
              {MONTHS.map((month, index) => <option key={month} value={index}>{month}</option>)}
            </select>
          </label>
        </div>

        <div ref={dayStripRef} className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Choose a day">
          {Array.from({ length: monthDays }, (_, index) => {
            const day = index + 1;
            const key = dayKey(historyMonth, day);
            const count = activityCounts.get(key) ?? 0;
            const selected = selectedDay === key;
            const weekday = new Date(historyMonth.year, historyMonth.month, day).toLocaleDateString('en-GB', {
              weekday: 'short',
            });
            return (
              <button
                key={key}
                data-history-day={key}
                type="button"
                onClick={() => setSelectedDay(key)}
                aria-pressed={selected}
                aria-label={`${weekday} ${day}, ${count} ${count === 1 ? 'session' : 'sessions'}`}
                className={`flex w-[58px] shrink-0 flex-col items-center gap-2 rounded-[13px] border px-2 py-3 transition-colors ${
                  count > 0
                    ? selected
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : selected
                      ? 'border-gray-900 bg-gray-900 text-white'
                      : 'border-shell-border bg-white text-gray-300'
                }`}
              >
                <span className={`text-[12px] leading-none ${selected ? 'text-white' : count > 0 ? 'text-emerald-700' : 'text-gray-400'}`}>
                  {weekday}
                </span>
                <span className="text-[20px] font-semibold leading-none tabular-nums">{String(day).padStart(2, '0')}</span>
                <span className={`min-h-3 text-[10px] font-semibold tabular-nums ${selected ? 'text-white/90' : count > 0 ? 'text-emerald-700' : 'text-transparent'}`}>
                  {count > 0 ? count : '0'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {truncated ? <p className="text-[13px] text-shell-muted">{TRUNCATED_HISTORY_NOTE}</p> : null}
      {error ? (
        <p className="text-[13px] text-red-700">{error}</p>
      ) : loading ? (
        <div className="space-y-4 py-2" aria-busy="true">
          <div className="flex animate-pulse gap-3">
            <div className="h-3 w-12 rounded bg-shell-hover" />
            <div className="h-14 flex-1 rounded bg-shell-hover" />
          </div>
          <div className="flex animate-pulse gap-3">
            <div className="h-3 w-12 rounded bg-shell-hover" />
            <div className="h-14 flex-1 rounded bg-shell-hover" />
          </div>
        </div>
      ) : rows.length === 0 ? (
        <p className="py-2 text-[13px] text-shell-muted">No completed sessions in {MONTHS[historyMonth.month]} {historyMonth.year}.</p>
      ) : sessions.length === 0 ? (
        <p className="py-2 text-[13px] text-shell-muted">No sessions on {formatDayLabel(selectedDay)}.</p>
      ) : (
        <div className="space-y-3">
          <h3 className="text-[14px] font-semibold text-shell-text">
            Activity on {formatDayLabel(selectedDay)} <span className="font-normal text-shell-muted">({sessions.length})</span>
          </h3>
          <SessionTimeline rows={sessions} timeZone={timeZone} />
        </div>
      )}
    </section>
  );
}
