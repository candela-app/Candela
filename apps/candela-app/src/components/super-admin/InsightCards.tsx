'use client';

import { DAY_PARTS, type GameTotals, type PracticeTimes, type PracticeWeek, type WeekComparison } from '@candela/shared';
import type { ReactNode } from 'react';
import { formatDate } from '@/components/admin/admin-types';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { BarChart, ColumnChart, GapChart, GOLD, NAVY } from './Charts';
import { gameTitle } from './GamesPanel';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SESSIONS = [{ label: 'Sessions', color: NAVY }];
const TOP_GAMES = 8;
/** With fewer patients than this, a low share says little about the game. */
const MIN_PRESCRIBED = 3;

export function comparedWithBefore({ now, before }: WeekComparison): string {
  if (now === before) return 'Same as the week before';
  return `${Math.abs(now - before)} ${now > before ? 'more' : 'fewer'} than the week before`;
}

export function InsightCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`${styles.card} min-w-0 p-5 sm:p-6`}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[16px] font-semibold">{title}</h2>
        {action}
      </div>
      <p className="mt-0.5 text-pretty text-[13px] text-[var(--doc-muted)]">{description}</p>
      {children}
    </section>
  );
}

/** Two cards: what is played, and what is prescribed next to what is played. */
export function GameCards({ games }: { games: GameTotals[] }) {
  const played = games.filter((game) => game.sessions > 0).sort((a, b) => b.sessions - a.sessions);
  const prescribed = games.filter((game) => game.prescribedTo > 0).sort((a, b) => b.prescribedTo - a.prescribedTo);
  const skipped = prescribed
    .filter((game) => game.prescribedTo >= MIN_PRESCRIBED && game.patients < game.prescribedTo / 2)
    .sort((a, b) => a.patients / a.prescribedTo - b.patients / b.prescribedTo);
  const unplayed = games.filter((game) => game.sessions === 0);
  return (
    <>
      <InsightCard title="Most played games" description="Sessions in the last 30 days">
        <BarChart
          series={SESSIONS}
          rows={played.slice(0, TOP_GAMES).map((game) => ({
            id: game.gameId,
            label: gameTitle(game.gameId),
            values: [game.sessions],
            note: `Played by ${game.patients} ${game.patients === 1 ? 'patient' : 'patients'}`,
          }))}
          empty="No game was played in the last 30 days."
        />
        {unplayed.length > 0 && played.length > 0 ? (
          <p className="mt-4 border-t border-[var(--doc-border)] pt-3 text-pretty text-[12px] leading-[18px] text-[var(--doc-muted)]">
            Not played in 30 days: {unplayed.map((game) => gameTitle(game.gameId)).join(', ')}
          </p>
        ) : null}
      </InsightCard>
      <InsightCard
        title="Most prescribed games"
        description="Patients with the game in their plan now, next to patients who played it in the last 30 days"
      >
        <GapChart
          series={[
            { label: 'Have it in their plan', color: NAVY },
            { label: 'Played it', color: GOLD },
          ]}
          rows={prescribed.slice(0, TOP_GAMES).map((game) => ({
            id: game.gameId,
            label: gameTitle(game.gameId),
            values: [game.prescribedTo, game.patients],
          }))}
          empty="No game is prescribed yet."
        />
        <p className="mt-4 border-t border-[var(--doc-border)] pt-3 text-pretty text-[12px] leading-[18px] text-[var(--doc-muted)]">
          {skipped.length > 0
            ? `Prescribed, but played by fewer than half as many patients in 30 days: ${skipped
                .map((game) => `${gameTitle(game.gameId)} (${game.patients} against ${game.prescribedTo})`)
                .join(', ')}`
            : `A game prescribed to ${MIN_PRESCRIBED} or more patients but rarely played is named here.`}
        </p>
      </InsightCard>
    </>
  );
}

export function WeekdayChart({ weekdays }: { weekdays: number[] }) {
  return (
    <ColumnChart
      series={SESSIONS}
      columns={WEEKDAYS.map((label, index) => ({ id: label, label, short: label.slice(0, 3), values: [weekdays[index]] }))}
      empty="Nobody practised in the last 30 days."
    />
  );
}

export function PracticeTimesCard({ times, description }: { times: PracticeTimes; description: string }) {
  return (
    <InsightCard title="When patients practise" description={description}>
      <div className="grid gap-x-10 lg:grid-cols-2">
        <div>
          <ColumnChart
            series={SESSIONS}
            columns={DAY_PARTS.map((label, index) => ({
              id: label,
              label,
              short: label.split(' (')[0],
              values: [times.dayParts[index]],
            }))}
          />
        </div>
        <div>
          <WeekdayChart weekdays={times.weekdays} />
        </div>
      </div>
    </InsightCard>
  );
}

/** Names a week by its Monday. */
export const weekLabels = (weekStart: string) => ({
  id: weekStart,
  label: `Week of ${formatDate(`${weekStart}T00:00:00`)}`,
  short: new Date(`${weekStart}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
});

export function WeeksChart({ weeks, count, empty }: { weeks: PracticeWeek[]; count: 'practised' | 'joined'; empty: string }) {
  return (
    <ColumnChart
      series={[{ label: 'Patients', color: NAVY }]}
      columns={weeks.map((week) => ({ ...weekLabels(week.weekStart), values: [week[count]] }))}
      empty={empty}
    />
  );
}
