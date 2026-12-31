'use client';

import { CalendarCheck, Check, ChevronRight, Clock, CreditCard, Gamepad2, ListChecks, Play } from 'lucide-react';
import type { LottieHandle } from 'lottie-react';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  calendarDayKey,
  consistencyStreak,
  nextMilestone,
  practiceByDay,
  practiceMilestones,
  resolvedTimeZone,
  shiftUtcDateKey,
  type Milestone,
  type PatientPlanChange,
  type SessionUser,
} from '@candela/shared';
import streakFire from '@candela/shared/assets/lottie/streak-fire.json';
import { doctorDisplayName } from '@/components/admin/admin-types';
import patientStyles from '@/app/dashboard/PatientShell.module.css';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ProfileCompletionBanner } from '@/components/profile/ProfileCompletionBanner';
import { Loaded } from '@/components/super-admin/Loaded';
import { PracticeChart } from '@/components/super-admin/PracticeChart';
import { StatCard } from '@/components/super-admin/StatCard';
import type { StoredGameSessionRecord } from '@/lib/api';
import { MilestoneProgress } from './Achievements';
import { ExpandingCalendar } from './ExpandingCalendar';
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

const GREETING_MS = 5000;

/** Short enough for one line on a 360 px phone, and only things that are true for this Spark today. */
function welcomeMessages({
  streak,
  doneCount,
  total,
  nextTitle,
}: {
  streak: number;
  doneCount: number;
  total: number;
  nextTitle?: string;
}): string[] {
  if (total === 0) return ['Nice to see you!'];
  const streakText = streak > 1 ? [`${streak} days in a row. Great!`] : [];
  if (!nextTitle) return ['All done for today!', ...streakText, 'See you tomorrow!'];
  if (doneCount > 0) return [`${doneCount} done, ${total - doneCount} to go!`, ...streakText, `Next: ${nextTitle}`];
  return ['Ready to play today?', ...streakText, `First up: ${nextTitle}`];
}

/** The wish first, then each message once, then the wish again. Screen readers get only the wish. */
function Greeting({ wish, messages }: { wish: string; messages: string[] }) {
  const [step, setStep] = useState(0);
  const last = messages.length + 1;
  useEffect(() => {
    if (step >= last || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => setStep(step + 1), GREETING_MS);
    return () => clearTimeout(timer);
  }, [step, last]);
  const message = messages[step - 1];
  return (
    // The wish keeps its place while a message shows, so the page below does not move.
    <span className="grid">
      <span className={`col-start-1 row-start-1 ${message ? 'opacity-0' : step > 0 ? patientStyles.greetingIn : ''}`}>
        {wish}
      </span>
      {message ? (
        <span key={step} aria-hidden className={`col-start-1 row-start-1 ${patientStyles.greetingIn}`}>
          {message}
        </span>
      ) : null}
    </span>
  );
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
  calendarOpen,
  onExpandCalendar,
  onCloseCalendar,
  onOpenDay,
}: {
  session: SessionUser;
  sessions: StoredGameSessionRecord[];
  sessionCount: number;
  todayGames: PlanGame[];
  planSize: number;
  onOpenGame: (uiId: string) => void;
  onOpen: (page: PatientPage) => void;
  /** On a phone, the streak card grows into the calendar instead of opening the page. */
  calendarOpen: boolean;
  onExpandCalendar: () => void;
  onCloseCalendar: () => void;
  onOpenDay: (day: string) => void;
}) {
  const homeRef = useRef<HTMLElement>(null);
  const streakCardRef = useRef<HTMLElement>(null);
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

  const openNext = () => (next ? onOpenGame(next.uiId) : onOpen('games'));
  const nextLabel = next ? (doneCount > 0 ? 'Continue practice' : 'Start practice') : 'See all games';

  return (
    <>
      <main ref={homeRef} className={`${styles.mainContainer} max-sm:flex-[1_0_auto] max-sm:!gap-0 max-sm:!pb-7`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-balance text-[24px] font-semibold leading-tight max-sm:text-[20px]">
              <Greeting
                wish={`${greeting()}, ${firstName}`}
                messages={welcomeMessages({ streak, doneCount, total: todayGames.length, nextTitle: next?.title })}
              />
            </h1>
            <p className="mt-1 text-[14px] text-[var(--doc-muted)] max-sm:hidden">{status}</p>
          </div>
          <button
            type="button"
            onClick={openNext}
            className={`${styles.primaryBtn} min-h-[44px] !px-5 !text-[14px] max-sm:!hidden`}
          >
            <Play className="size-4" fill="currentColor" />
            {nextLabel}
          </button>
        </div>

        <PhoneHome
          streakCardRef={streakCardRef}
          streak={streak}
          week={week}
          today={today}
          games={todayGames}
          doneCount={doneCount}
          actionLabel={nextLabel}
          onAction={openNext}
          onOpenGame={onOpenGame}
          onOpenCalendar={onExpandCalendar}
          milestone={milestone}
          onOpenAchievements={() => onOpen('achievements')}
        />

        <div className="-mx-[13px] empty:hidden max-sm:pt-3">
          <ProfileCompletionBanner phoneRow />
        </div>

        <div className={`${styles.overviewMetricsGrid} max-sm:!hidden`}>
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

        <div className={`${styles.overviewSplitGrid} max-sm:!hidden`}>
          <section className={CARD}>
            <CardTitle
              action={
                <button type="button" onClick={() => onOpen('plan')} className={LINK_BTN}>
                  See your full plan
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
                <StreakFlame className="absolute -right-2 -top-3 h-[34px] w-[26px]" />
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

        <section className={`${CARD} max-sm:hidden`}>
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

        <div className="max-sm:hidden">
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
      <ExpandingCalendar
        open={calendarOpen}
        homeRef={homeRef}
        cardRef={streakCardRef}
        today={today}
        heading={<StreakHeading streak={streak} />}
        week={<WeekRow week={week} today={today} />}
        sessions={sessions}
        onClose={onCloseCalendar}
        onOpenDay={onOpenDay}
      />
    </>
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

function StreakFlame({ className }: { className: string }) {
  const fire = useRef<LottieHandle>(null);
  return (
    <StreakFire
      lottieRef={fire}
      src={streakFire}
      loop
      autoplay
      subscriptions={{ ready: () => fire.current?.play() }}
      className={`pointer-events-none ${className}`}
    />
  );
}

/** Home on a phone. It fills the first screen, and scrolls only when there is more. The start button stays in reach. */
function PhoneHome({
  streakCardRef,
  streak,
  week,
  today,
  games,
  doneCount,
  actionLabel,
  onAction,
  onOpenGame,
  onOpenCalendar,
  milestone,
  onOpenAchievements,
}: {
  streakCardRef: RefObject<HTMLElement>;
  streak: number;
  week: Array<{ day: string; sessions: number }>;
  today: string;
  games: PlanGame[];
  doneCount: number;
  actionLabel: string;
  onAction: () => void;
  onOpenGame: (uiId: string) => void;
  onOpenCalendar: () => void;
  milestone: Milestone | null;
  onOpenAchievements: () => void;
}) {
  const finished = games.length > 0 && doneCount === games.length;
  const unplayedFirst = [...games].sort((a, b) => Number(a.doneToday) - Number(b.doneToday));
  return (
    <div className="mt-3 flex flex-[1_0_auto] flex-col gap-3 sm:hidden">
      <section ref={streakCardRef} className={`${styles.card} shrink-0 px-3 pb-2 pt-2`}>
        <div className="flex items-center justify-between gap-2 pl-1">
          <div data-streak-heading>
            <StreakHeading streak={streak} />
          </div>
          <button type="button" data-calendar-button onClick={onOpenCalendar} className={`${LINK_BTN} min-h-[44px]`}>
            Calendar
          </button>
        </div>
        <div data-streak-week>
          <WeekRow week={week} today={today} />
        </div>
      </section>

      {finished ? (
        <section className={`${styles.card} flex flex-[1_0_auto] items-center gap-4 p-4 [@media(min-height:640px)]:flex-col [@media(min-height:640px)]:justify-center [@media(min-height:640px)]:text-center`}>
          <span
            aria-hidden
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"
          >
            <Check className="size-7" strokeWidth={2.6} />
          </span>
          <div>
            <h2 className="text-[20px] font-semibold">Well done!</h2>
            <p className="text-[14px] text-[var(--doc-muted)]">
              You finished today&apos;s practice.
            </p>
          </div>
        </section>
      ) : (
        // Takes the free height of the first screen, up to 90 px a game.
        <section
          className={`${styles.card} flex flex-[1_0_auto] flex-col px-4 pb-1 pt-3`}
          style={games.length > 0 ? { maxHeight: 58 + games.length * 90 } : undefined}
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[16px] font-semibold">Today&apos;s practice</h2>
            {games.length > 0 ? (
              <span className="text-[13px] tabular-nums text-[var(--doc-muted)]">
                {doneCount} of {games.length} played
              </span>
            ) : null}
          </div>
          {games.length === 0 ? (
            <p className="my-auto py-6 text-center text-[14px] text-[var(--doc-muted)]">
              Games appear here when your doctor adds them to your plan.
            </p>
          ) : (
            <>
              <div aria-hidden className="mt-2 flex shrink-0 gap-1">
                {unplayedFirst.map((game, index) => (
                  <span
                    key={game.uiId}
                    className={`h-1.5 flex-1 rounded-full ${index < doneCount ? 'bg-emerald-600' : 'bg-[var(--doc-border)]'}`}
                  />
                ))}
              </div>
              <ul className="flex flex-[1_0_auto] flex-col divide-y divide-[var(--doc-border)]">
                {unplayedFirst.map((game) => (
                  <PhoneGame key={game.uiId} game={game} onOpen={() => onOpenGame(game.uiId)} />
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {/* Not at the very bottom: some phone browsers draw their address bar over the end of the page. */}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-3 -mt-2 bg-[var(--doc-bg)] px-4 pb-6 pt-2">
        <button type="button" onClick={onAction} className={`${styles.primaryBtn} min-h-[52px] w-full !text-[16px]`}>
          <Play className="size-4" fill="currentColor" />
          {actionLabel}
        </button>
      </div>

      {milestone ? (
        <section className={`${styles.card} relative shrink-0 px-4 py-3`}>
          <h2 className="mb-1.5 text-[13px] font-semibold text-[var(--doc-muted)]">Next goal</h2>
          <MilestoneProgress milestone={milestone} />
          <ChevronRight aria-hidden className="absolute bottom-0 right-4 top-0 my-auto size-4 text-[var(--doc-muted)]" />
          <button
            type="button"
            aria-label="See all achievements"
            onClick={onOpenAchievements}
            className="absolute inset-0 cursor-pointer rounded-[13px] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
          />
        </section>
      ) : null}
    </div>
  );
}

function PhoneGame({ game, onOpen }: { game: PlanGame; onOpen: () => void }) {
  return (
    <li className="flex min-h-[48px] flex-[1_0_auto] flex-col">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-1 cursor-pointer items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
      >
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: game.accent }} />
        <span className="min-w-0 flex-1 text-[14px] font-semibold">{game.title}</span>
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

function StreakHeading({ streak }: { streak: number }) {
  return (
    <h2 className="flex items-center gap-2 text-[16px] font-semibold">
      <StreakFlame className="h-[46px] w-[36px] shrink-0" />
      <span className="text-[44px] leading-[56px] tabular-nums text-[var(--doc-primary)]">{streak}</span>
      {streak === 1 ? 'day in a row' : 'days in a row'}
    </h2>
  );
}

function WeekRow({ week, today }: { week: Array<{ day: string; sessions: number }>; today: string }) {
  return (
    <ul className="grid grid-cols-7 gap-1">
      {week.map((day) => (
        <WeekDay key={day.day} day={day.day} played={day.sessions > 0} isToday={day.day === today} />
      ))}
    </ul>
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
