'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { calendarDayKey, practiceByDay, resolvedTimeZone, shiftUtcDateKey } from '@candela/shared';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { moduleName } from '@/components/doctor/DoctorPatientAssignments';
import type { StoredGameSessionRecord } from '@/lib/api';
import { CARD, PatientPageFrame, dayName, plural, practiceTime } from './PatientUi';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

const lastDayOf = (month: string) => shiftUtcDateKey(`${shiftMonth(month, 1)}-01`, -1);

interface PracticeCalendarProps {
  sessions: StoredGameSessionRecord[];
  onOpenDay: (day: string) => void;
}

export function PracticeCalendar(props: PracticeCalendarProps) {
  return (
    <PatientPageFrame title="Calendar" description="The days you practised, and what you played.">
      <CalendarMonth {...props} />
    </PatientPageFrame>
  );
}

/** The month and the chosen day. `flat` leaves out the two cards, for use inside another card. */
export function CalendarMonth({ sessions, onOpenDay, flat = false }: PracticeCalendarProps & { flat?: boolean }) {
  const timeZone = resolvedTimeZone();
  const today = calendarDayKey(new Date().toISOString(), timeZone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const days = practiceByDay(sessions, `${month}-01`, lastDayOf(month), timeZone);
  const practised = days.filter((day) => day.sessions > 0);
  const chosen = days.find((day) => day.day === selected);
  const chosenGames = new Map<string, number>();
  for (const row of sessions) {
    if (calendarDayKey(row.recordedAt, timeZone) !== selected) continue;
    chosenGames.set(row.gameId, (chosenGames.get(row.gameId) ?? 0) + 1);
  }
  const blanks = (new Date(`${month}-01T12:00:00Z`).getUTCDay() + 6) % 7;
  const monthName = new Date(`${month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  function openMonth(next: string) {
    setMonth(next);
    const played = sessions
      .map((row) => calendarDayKey(row.recordedAt, timeZone))
      .filter((day) => day.startsWith(next))
      .sort();
    setSelected(next === today.slice(0, 7) ? today : played[played.length - 1] ?? `${next}-01`);
  }

  return (
    <div className={flat ? 'space-y-5' : styles.overviewSplitGrid}>
      <section aria-label={monthName} className={flat ? '' : CARD}>
        <div className="flex items-center justify-between gap-2">
          <h2 aria-live="polite" className="text-[16px] font-semibold">
            {monthName}
          </h2>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => openMonth(shiftMonth(month, -1))}
              className={`${styles.secondaryBtn} size-10 !p-0`}
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Next month"
              disabled={month >= today.slice(0, 7)}
              onClick={() => openMonth(shiftMonth(month, 1))}
              className={`${styles.secondaryBtn} size-10 !p-0`}
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
        <div aria-hidden className="mt-4 grid grid-cols-7 text-center text-[12px] font-semibold text-[var(--doc-muted)]">
          {WEEKDAYS.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-7 gap-1 sm:gap-2">
          {Array.from({ length: blanks }, (_, index) => (
            <span key={`blank-${index}`} />
          ))}
          {days.map(({ day, sessions: count }) => (
            <button
              key={day}
              data-day={day}
              type="button"
              disabled={day > today}
              aria-pressed={day === selected}
              aria-label={`${dayName(day)}: ${count ? plural(count, 'session') : 'no practice'}`}
              onClick={() => setSelected(day)}
              className={`flex h-12 cursor-pointer flex-col items-center justify-center rounded-[10px] border text-[14px] font-semibold tabular-nums transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--doc-primary)] disabled:cursor-default disabled:opacity-40 sm:h-16 ${
                count > 0
                  ? 'border-[var(--doc-success-border)] bg-[var(--doc-success-bg)] text-[var(--doc-success-text)]'
                  : 'border-[var(--doc-border)] bg-white'
              } ${day === selected ? 'ring-2 ring-[var(--doc-primary)]' : ''}`}
            >
              {Number(day.slice(8))}
              <span className="h-3.5 text-[10px] leading-[14px] sm:text-[11px]">
                {count > 0 ? <>{count}<span className="hidden sm:inline"> {count === 1 ? 'session' : 'sessions'}</span></> : day === today ? 'Today' : ''}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-4 text-[13px] text-[var(--doc-muted)]">
          {practised.length > 0
            ? `${plural(practised.length, 'practice day')} and ${plural(practised.reduce((sum, day) => sum + day.sessions, 0), 'session')} this month.`
            : 'No practice saved this month.'}
        </p>
      </section>

      <section aria-live="polite" className={flat ? 'border-t border-[var(--doc-border)] pt-4' : CARD}>
        <h2 className="text-[16px] font-semibold">{dayName(selected)}</h2>
        {chosen && chosen.sessions > 0 ? (
          <>
            <p className="mt-1 text-[13px] text-[var(--doc-muted)]">
              {plural(chosen.sessions, 'session')}, {practiceTime(chosen.durationSec)} of game time
            </p>
            <ul className="mt-3 divide-y divide-[var(--doc-border)] border-y border-[var(--doc-border)] text-[13px]">
              {Array.from(chosenGames, ([gameId, count]) => (
                <li key={gameId} className="flex justify-between gap-3 py-2.5">
                  <span className="font-semibold">{moduleName(gameId)}</span>
                  <span className="shrink-0 text-[var(--doc-muted)]">{plural(count, 'session')}</span>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => onOpenDay(selected)} className={`${styles.secondaryBtn} mt-4`}>
              See the results
            </button>
          </>
        ) : (
          <p className="mt-2 text-[13px] text-[var(--doc-muted)]">No practice on this day.</p>
        )}
      </section>
    </div>
  );
}
