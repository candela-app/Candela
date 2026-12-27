'use client';

import { Play } from 'lucide-react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { PrescriptionPractice } from '@/components/shared/PrescriptionPractice';
import type { PlanGame } from './PatientHome';
import { PatientPageFrame, longDate, plural } from './PatientUi';

export interface PlanPageGame extends PlanGame {
  catalogId: string;
  body: string;
  levelNames: string[];
  lastPlayedAt: string | null;
}

export function MyPlan({
  games,
  prescribed,
  linked,
  onOpenGame,
}: {
  games: PlanPageGame[];
  /** The doctor chose the games. Otherwise the patient may play all of them. */
  prescribed: boolean;
  linked: boolean;
  onOpenGame: (uiId: string) => void;
}) {
  const description = prescribed
    ? `${plural(games.length, 'game')} chosen by your doctor.`
    : games.length === 0
      ? 'Your doctor has not added any games yet.'
      : linked
        ? 'Your doctor has not chosen games yet, so you can play all of them.'
        : 'You have no doctor linked, so you can play every game.';
  return (
    <PatientPageFrame title="My plan" description={description}>
      {games.length > 0 ? (
        <ul className="grid gap-4 max-sm:gap-3 md:grid-cols-2">
          {games.map((game) => (
            <li key={game.uiId} className={`${styles.card} flex flex-col p-5 max-sm:p-4`}>
              <div className="flex items-start gap-3">
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-white"
                  style={{ backgroundColor: game.accent }}
                >
                  {game.title.slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold">{game.title}</h2>
                  <p className="text-pretty text-[13px] leading-[19px] text-[var(--doc-muted)]">{game.body}</p>
                </div>
              </div>
              {game.levelNames.length > 0 ? (
                <p className="mt-3 text-pretty text-[13px] leading-[20px]">
                  <span className="text-[var(--doc-muted)]">{plural(game.levelNames.length, 'level')}: </span>
                  {game.levelNames.join(', ')}
                </p>
              ) : null}
              <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                <p className="text-[12px] text-[var(--doc-muted)]">
                  {game.doneToday ? 'Played today' : game.lastPlayedAt ? `Last played ${longDate(game.lastPlayedAt)}` : 'Not played yet'}
                </p>
                <button
                  type="button"
                  aria-label={`Play ${game.title}`}
                  onClick={() => onOpenGame(game.uiId)}
                  className={`${styles.secondaryBtn} shrink-0`}
                >
                  <Play className="size-3.5" fill="currentColor" /> Play
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {prescribed ? <PrescriptionPractice audience="patient" /> : null}
    </PatientPageFrame>
  );
}
