'use client';

import type { PatientPrescriptionPractice } from '@candela/shared';
import { ChevronDown, Play } from 'lucide-react';
import { useState } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { PrescriptionPractice } from '@/components/shared/PrescriptionPractice';
import { myPrescriptionPracticePath } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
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
  const [listOpen, setListOpen] = useState(false);
  // The same request as the levels section, so it is sent once.
  const practice = useLoad<PatientPrescriptionPractice>(prescribed ? myPrescriptionPracticePath() : null).data;
  const activitiesEmpty = practice ? practice.activities.length + practice.modulesWithoutLevels.length === 0 : false;
  // On a phone the games wait behind a button, unless there are no activities to show in their place.
  const foldGames = prescribed && !activitiesEmpty;
  const showList = !foldGames || listOpen;
  const openByCatalogId = (catalogId: string) => {
    const game = games.find((item) => item.catalogId === catalogId);
    return game ? () => onOpenGame(game.uiId) : undefined;
  };
  const description = prescribed
    ? `${plural(games.length, 'game')} chosen by your doctor.`
    : games.length === 0
      ? 'Your doctor has not added any games yet.'
      : linked
        ? 'Your doctor has not chosen games yet, so you can play all of them.'
        : 'You have no doctor linked, so you can play every game.';
  return (
    <PatientPageFrame title="Your plan" description={description}>
      {games.length > 0 ? (
        <ul className="grid gap-4 max-sm:hidden md:grid-cols-2">
          {games.map((game) => (
            <li key={game.uiId} className={`${styles.card} flex flex-col p-5`}>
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
                  {lastPlayed(game)}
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
      {prescribed ? <PrescriptionPractice audience="patient" playModule={openByCatalogId} /> : null}
      {games.length > 0 ? (
        <section className={`${styles.card} px-4 sm:hidden`}>
          {foldGames ? (
            <button
              type="button"
              aria-expanded={listOpen}
              onClick={() => setListOpen((open) => !open)}
              className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 text-left text-[15px] font-semibold"
            >
              All games in your plan ({games.length})
              <ChevronDown aria-hidden className={`size-4 text-[var(--doc-muted)] transition-transform ${listOpen ? 'rotate-180' : ''}`} />
            </button>
          ) : null}
          {showList ? (
            <ul className={`divide-y divide-[var(--doc-border)] ${foldGames ? 'border-t border-[var(--doc-border)]' : ''}`}>
              {games.map((game) => (
                <PhoneGame key={game.uiId} game={game} onOpen={() => onOpenGame(game.uiId)} />
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </PatientPageFrame>
  );
}

const lastPlayed = (game: PlanPageGame) =>
  game.doneToday ? 'Played today' : game.lastPlayedAt ? `Last played ${longDate(game.lastPlayedAt)}` : 'Not played yet';

function PhoneGame({ game, onOpen }: { game: PlanPageGame; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 py-2 text-left">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: game.accent }} />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">{game.title}</span>
          <span className="block text-[12px] text-[var(--doc-muted)]">{lastPlayed(game)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--doc-primary)]">
          <Play aria-hidden className="size-3.5" fill="currentColor" /> Play
        </span>
      </button>
    </li>
  );
}
