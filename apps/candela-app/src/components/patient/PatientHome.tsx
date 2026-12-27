'use client';

import { CalendarCheck, Check, ChevronRight, Clock, CreditCard, Gamepad2, ListChecks, Play } from 'lucide-react';
import type { LottieHandle } from 'lottie-react';
import dynamic from 'next/dynamic';
import { useRef } from 'react';
import {
  calendarDayKey,
  consistencyStreak,
  nextMilestone,
  practiceByDay,
  practiceMilestones,
  resolvedTimeZone,
  shiftUtcDateKey,
  type PatientPlanChange,
  type SessionUser,
} from '@candela/shared';
import streakFire from '@candela/shared/assets/lottie/streak-fire.json';
import { doctorDisplayName } from '@/components/admin/admin-types';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ProfileCompletionBanner } from '@/components/profile/ProfileCompletionBanner';
import { Loaded } from '@/components/super-admin/Loaded';
import { PracticeChart } from '@/components/super-admin/PracticeChart';
import { StatCard } from '@/components/super-admin/StatCard';
import type { StoredGameSessionRecord } from '@/lib/api';
import { MilestoneProgress } from './Achievements';
import { CARD, CardTitle, LINK_BTN, plural, practiceTime } from './PatientUi';
import { planChangeSummary } from './plan-change';
import type { PatientPage } from './sections';

const StreakFire = dynamic(() => import('lottie-react').then((mod) => mod.Lottie), { ssr: false });

export interface PlanGame {
  uiId: string;
  title: string;
  accent: string;
  levelCount: number;
  doneToday: boolean;
}

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

function mondayOf(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return shiftUtcDateKey(day, weekday === 0 ? -6 : 1 - weekday);
}

export function PatientHome({
  session,
  sessions,
  sessionCount,
  todayGames,
  planSize,
  onOpenGame,
  onOpen,
}: {
  session: SessionUser;
  sessions: StoredGameSessionRecord[];
  sessionCount: number;
  todayGames: PlanGame[];
  planSize: number;
  onOpenGame: (uiId: string) => void;
  onOpen: (page: PatientPage) => void;
}) {
  const fire = useRef<LottieHandle>(null);
  const timeZone = resolvedTimeZone();
  const today = calendarDayKey(new Date().toISOString(), timeZone);
  const month = practiceByDay(sessions, shiftUtcDateKey(today, -29), today, timeZone);
  const monday = mondayOf(today);
  const week = practiceByDay(sessions, monday, shiftUtcDateKey(monday, 6), timeZone);
  const weekDays = week.filter((day) => day.sessions > 0).length;
  const weekSeconds = week.reduce((sum, day) => sum + day.durationSec, 0);
  const streak = consistencyStreak(sessions.map((row) => row.recordedAt), new Date(), timeZone);
  const doneCount = todayGames.filter((game) => game.doneToday).length;
  const next = todayGames.find((game) => !game.doneToday);
  const patient = session.patient;
  const trial = patient?.trial;
  const milestone = nextMilestone(practiceMilestones(milestoneTotals(sessions, sessionCount, timeZone)));
  const firstName = session.user.name.trim().split(/\s+/)[0] || 'there';

  const status = todayGames.length === 0
    ? 'You have no games in your plan yet.'
    : next
      ? `${plural(todayGames.length - doneCount, 'game')} left for today.`
      : 'You have played every game suggested for today. Well done!';

  return (
    <main className={styles.mainContainer}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-balance text-[24px] font-semibold leading-tight">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-1 text-[14px] text-[var(--doc-muted)]">{status}</p>
        </div>
        <button
          type="button"
          onClick={() => (next ? onOpenGame(next.uiId) : onOpen('games'))}
          className={`${styles.primaryBtn} min-h-[44px] !px-5 !text-[14px]`}
        >
          <Play className="size-4" fill="currentColor" />
          {next ? (doneCount > 0 ? 'Continue practice' : 'Start practice') : 'See all games'}
        </button>
      </div>

      <div className="-mx-[13px] empty:hidden">
        <ProfileCompletionBanner />
      </div>

      <div className={styles.overviewMetricsGrid}>
        <StatCard label="Game time this week" value={practiceTime(weekSeconds)} note="Saved in finished games" icon={Clock} />
        <StatCard label="Days practised this week" value={`${weekDays} of 7`} note="Monday to Sunday" icon={CalendarCheck} />
        <StatCard label="Sessions so far" value={sessionCount} note="Finished games" icon={ListChecks} />
        {trial?.active ? (
          <StatCard
            label="Free trial"
            value={plural(trial.daysRemaining ?? 0, 'day')}
            note="Left"
            icon={CreditCard}
            href="/dashboard?page=subscription"
          />
        ) : (
          <StatCard label="Games in your plan" value={planSize} note="Ready to play" icon={Gamepad2} href="/dashboard?page=plan" />
        )}
      </div>

      <div className={styles.overviewSplitGrid}>
        <section className={CARD}>
          <CardTitle
            action={
              <button type="button" onClick={() => onOpen('plan')} className={LINK_BTN}>
                See my full plan
              </button>
            }
          >
            Today&apos;s practice
          </CardTitle>
          {todayGames.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-[var(--doc-muted)]">
              Games appear here when your doctor adds them to your plan.
            </p>
          ) : (
            <>
              <p className="mt-1 text-[13px] text-[var(--doc-muted)]">
                {doneCount} of {todayGames.length} played
                {planSize > todayGames.length ? '. Different games come up on other days.' : ''}
              </p>
              <ul className="mt-3 divide-y divide-[var(--doc-border)] border-t border-[var(--doc-border)]">
                {todayGames.map((game) => (
                  <TodayGame key={game.uiId} game={game} onOpen={() => onOpenGame(game.uiId)} />
                ))}
              </ul>
            </>
          )}
        </section>

        <div className="space-y-5">
        <section className={CARD}>
          <CardTitle
            action={
              <button type="button" onClick={() => onOpen('calendar')} className={LINK_BTN}>
                Calendar
              </button>
            }
          >
            Your week
          </CardTitle>
          <div className="mt-3 flex items-center gap-4">
            <span className="relative flex size-[72px] shrink-0 items-center justify-center rounded-full bg-[var(--doc-success-bg)] text-[34px] font-semibold tabular-nums text-[var(--doc-success-text)]">
              {streak}
              <StreakFire
                lottieRef={fire}
                src={streakFire}
                loop
                autoplay
                subscriptions={{ ready: () => fire.current?.play() }}
                className="pointer-events-none absolute -right-2 -top-3 h-[34px] w-[26px]"
              />
            </span>
            <p className="text-[13px] leading-[21px] text-[var(--doc-muted)]">
              <span className="block text-[14px] font-semibold text-[var(--doc-text)]">
                {streak === 1 ? 'day in a row' : 'days in a row'}
              </span>
              {streak > 0 ? 'One finished game a day keeps it going.' : 'Finish one game to start.'}
            </p>
          </div>
          <ul className="mt-4 grid grid-cols-7 gap-1">
            {week.map((day) => (
              <WeekDay key={day.day} day={day.day} played={day.sessions > 0} isToday={day.day === today} />
            ))}
          </ul>
        </section>
        <section className={CARD}>
          <CardTitle
            action={
              <button type="button" onClick={() => onOpen('achievements')} className={LINK_BTN}>
                See all
              </button>
            }
          >
            Next achievement
          </CardTitle>
          <div className="mt-3">
            {milestone ? (
              <MilestoneProgress milestone={milestone} />
            ) : (
              <p className="text-[13px] text-[var(--doc-muted)]">You have reached every achievement. Well done!</p>
            )}
          </div>
        </section>
        </div>
      </div>

      <section className={CARD}>
        <CardTitle
          action={
            <button type="button" onClick={() => onOpen('analytics')} className={LINK_BTN}>
              My progress
            </button>
          }
        >
          Practice in the last 30 days
        </CardTitle>
        {month.some((day) => day.sessions > 0) ? (
          <PracticeChart days={month} detail={{ label: 'Game time', of: (day) => practiceTime(day.durationSec) }} />
        ) : (
          <p className="py-8 text-center text-[13px] text-[var(--doc-muted)]">
            Your chart starts after your first finished game.
          </p>
        )}
      </section>

      <div>
        <section className={CARD}>
          <CardTitle
            action={
              <button type="button" onClick={() => onOpen('doctor')} className={LINK_BTN}>
                Open
              </button>
            }
          >
            My doctor
          </CardTitle>
          <p className="mt-3 text-[15px] font-semibold">
            {patient?.doctorName ? doctorDisplayName(patient.doctorName) : 'No doctor linked'}
          </p>
          {session.organization ? (
            <p className="text-[13px] text-[var(--doc-muted)]">{session.organization.name}</p>
          ) : null}
          <div className="mt-3 border-t border-[var(--doc-border)] pt-3 text-[13px] leading-[21px]">
            {patient?.doctorId ? (
              <Loaded<PatientPlanChange[]> path="/api/me/plan-changes">
                {([latest]) => (
                  <p>
                    <span className="text-[var(--doc-muted)]">Last change to your plan: </span>
                    {latest ? planChangeSummary(latest) : 'none yet'}
                  </p>
                )}
              </Loaded>
            ) : (
              <p className="text-[var(--doc-muted)]">You can practise on your own, or link to a doctor with their DocID.</p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

/** Totals behind the achievements. The session count covers every session, the rest those loaded here. */
export function milestoneTotals(sessions: StoredGameSessionRecord[], sessionCount: number, timeZone: string) {
  return {
    sessions: sessionCount,
    days: new Set(sessions.map((row) => calendarDayKey(row.recordedAt, timeZone))).size,
    games: new Set(sessions.map((row) => row.gameId)).size,
  };
}

function TodayGame({ game, onOpen }: { game: PlanGame; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="group flex min-h-[60px] w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-[var(--doc-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
      >
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white"
          style={{ backgroundColor: game.accent }}
        >
          {game.title.slice(0, 1)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">{game.title}</span>
          <span className="block text-[12px] text-[var(--doc-muted)]">{plural(game.levelCount, 'level')} in your plan</span>
        </span>
        {game.doneToday ? (
          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--doc-success-text)]">
            <Check className="size-4" strokeWidth={2.4} /> Played
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--doc-primary)]">
            Play <ChevronRight className="size-4" />
          </span>
        )}
      </button>
    </li>
  );
}

function WeekDay({ day, played, isToday }: { day: string; played: boolean; isToday: boolean }) {
  const name = new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long' });
  return (
    <li
      aria-label={`${name}${isToday ? ', today' : ''}: ${played ? 'practised' : 'no practice'}`}
      className={`flex flex-col items-center gap-1.5 rounded-[10px] py-2 ${
        isToday ? 'bg-[var(--doc-primary-soft)] ring-1 ring-[var(--doc-primary-border)]' : ''
      }`}
    >
      <span
        className={`flex size-7 items-center justify-center rounded-full ${
          played ? 'bg-emerald-600 text-white' : 'border border-[var(--doc-border-strong)] bg-white'
        }`}
      >
        {played ? <Check className="size-4" strokeWidth={2.6} /> : null}
      </span>
      <span className="text-[11px] font-semibold text-[var(--doc-muted)]">{name.slice(0, 3)}</span>
    </li>
  );
}
