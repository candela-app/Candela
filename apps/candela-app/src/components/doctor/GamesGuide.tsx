'use client';

import {
  CATALOG_TO_UI_MODULE,
  GAME_FAMILIES,
  HOW_TO_PLAY,
  MODULE_LEVELS,
  PEDIATRIC_GAME_FAMILIES,
  STOP_IF_UNWELL,
  type DoctorCaseload,
  type TherapyModuleId,
} from '@candela/shared';
import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, PageHeading } from '@/components/admin/AdminUi';
import { plural } from '@/components/patient/PatientUi';
import { HowToPlayVisual } from '@/components/shared/HowToPlayManual';
import { useAuth } from '@/lib/auth-context';
import { MODULE_CARDS } from '@/lib/shell';
import { useLoad } from '@/lib/use-load';
import { caseloadPath } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { moduleName } from './DoctorPatientAssignments';

/** What a game is practice for, in everyday words. Not a medical claim. */
const PRACTISES: Record<TherapyModuleId, string> = {
  rotatory: 'Finding and tapping things that move. It does not test eyesight or knowing letters.',
  sorting: 'Telling letters and numbers apart, and putting them in order.',
  mobile_target: 'Following a bouncing target on a dark screen.',
  pursuit: 'Following a moving target and leaving the others alone.',
  computer_vision: 'Keeping the eyes on one point.',
  number_search: 'Finding something in a crowded picture.',
  peripheral_view: 'Noticing things at the side while looking at the center.',
  pattern_match: 'Remembering something seen for a moment, and telling similar things apart.',
  location_memory: 'Remembering where things are.',
  direction_sense: 'Turning a shape in the mind.',
  familiar_faces: 'Recognising people they know.',
  bee_tracing: 'Following a path smoothly with the eyes and the hand.',
  geoboard: 'Using the eyes and the hand together, and remembering shapes.',
};

const FOR_CHILDREN = new Set(PEDIATRIC_GAME_FAMILIES.flatMap((family) => family.moduleIds));

/** The bar on top of a phone screen, with some space. The same as `scroll-mt-20`. */
const HEADER_SPACE = 80;

/** Every game in one list. A phone opens the rules under the game; a computer shows them next to the list. */
export function GamesGuide() {
  const turnedOff = useAuth().session?.disabledModuleIds ?? [];
  // The guide does not wait for this. It only adds how many Sparks have a game.
  const { data: caseload } = useLoad<DoctorCaseload>(useMemo(caseloadPath, []), { keepPrevious: true });
  const [chosen, setChosen] = useState<TherapyModuleId>(GAME_FAMILIES[0].moduleIds[0]);
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLLIElement>(null);

  // Closing a game above moves the chosen one up, maybe out of view.
  useEffect(() => {
    if (open && row.current && row.current.getBoundingClientRect().top < HEADER_SPACE) row.current.scrollIntoView();
  }, [chosen, open]);

  const details = (id: TherapyModuleId) => (
    <GameDetails
      id={id}
      sparks={caseload ? caseload.patients.filter((patient) => patient.prescribedGameIds.includes(id)).length : null}
    />
  );

  return (
    <>
      <div className="max-sm:[&_p]:hidden">
        <PageHeading title="Games guide" description="How to play each game, and what it is practice for." />
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start lg:gap-5">
        <div className="space-y-4">
          {GAME_FAMILIES.map((family) => (
            <section key={family.id} aria-labelledby={`family-${family.id}`}>
              <h2 id={`family-${family.id}`} className="text-[14px] font-semibold">
                {family.title}
              </h2>
              <p className="text-[12px] leading-4 text-[var(--doc-muted)]">{family.body}</p>
              <ul className={`${styles.card} mt-1.5 divide-y divide-[var(--doc-border)] px-4 lg:px-2`}>
                {family.moduleIds.map((id) => {
                  const isChosen = id === chosen;
                  const accent = MODULE_CARDS.find((card) => card.uiId === CATALOG_TO_UI_MODULE[id])?.accent ?? family.accent;
                  return (
                    <li key={id} ref={isChosen ? row : undefined} className="scroll-mt-20">
                      <button
                        type="button"
                        aria-expanded={isChosen && open}
                        onClick={() => {
                          setOpen(isChosen ? !open : true);
                          setChosen(id);
                        }}
                        className={`flex min-h-[60px] w-full cursor-pointer items-center gap-3 rounded-[10px] py-2.5 text-left focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] lg:px-3 ${
                          isChosen ? 'lg:bg-[var(--doc-primary-soft)]' : 'lg:hover:bg-[var(--doc-surface-subtle)]'
                        }`}
                      >
                        <span aria-hidden className="size-2.5 shrink-0 self-start rounded-full max-lg:mt-1.5 lg:mt-1.5" style={{ backgroundColor: accent }} />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-semibold leading-5">
                            {moduleName(id)}
                            {FOR_CHILDREN.has(id) ? <Badge tone="primary">Also for children</Badge> : null}
                            {turnedOff.includes(id) ? <Badge tone="warning">Turned off for now</Badge> : null}
                          </span>
                          <span className="mt-0.5 block text-pretty text-[13px] leading-[18px] text-[var(--doc-muted)]">
                            {HOW_TO_PLAY[id].subtitle}
                          </span>
                        </span>
                        <ChevronDown
                          aria-hidden
                          className={`size-[18px] shrink-0 text-[var(--doc-muted)] transition-transform motion-reduce:transition-none lg:-rotate-90 ${
                            isChosen && open ? 'max-lg:rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isChosen && open ? <div className="pb-4 lg:hidden">{details(id)}</div> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        <section aria-labelledby="chosen-game" className={`${styles.card} p-6 max-lg:hidden lg:sticky lg:top-4`}>
          <h2 id="chosen-game" className="mb-3 text-[19px] font-semibold">
            {moduleName(chosen)}
          </h2>
          {details(chosen)}
        </section>
      </div>
      <p className="max-w-[640px] text-pretty text-[13px] leading-5 text-[var(--doc-muted)]">
        <span className="font-semibold text-[var(--doc-text)]">Sparks see this before every game:</span> {STOP_IF_UNWELL}
      </p>
    </>
  );
}

/** The rules are the ones the Spark reads before the game, so the doctor can explain it in the same words. */
function GameDetails({ id, sparks }: { id: TherapyModuleId; sparks: number | null }) {
  const levels = MODULE_LEVELS[id];
  const heading = 'text-[13px] font-semibold text-[var(--doc-muted)]';
  return (
    <div className="space-y-4">
      <div aria-hidden>
        <HowToPlayVisual moduleId={id} />
      </div>
      <div>
        <h3 className={heading}>How to play</h3>
        <ol className="mt-2 space-y-3">
          {HOW_TO_PLAY[id].steps.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span
                aria-hidden
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary)] text-[12px] font-semibold text-white"
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold leading-6">{step.title}</p>
                <p className="text-pretty text-[14px] leading-[21px]">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div>
        <h3 className={heading}>Practice for</h3>
        <p className="mt-0.5 text-pretty text-[14px] leading-[21px]">{PRACTISES[id]}</p>
      </div>
      {levels.length > 1 ? (
        <div>
          <h3 className={heading}>{levels.length} levels</h3>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {levels.map((level) => (
              <li key={level.id} className="rounded-full border border-[var(--doc-border)] px-2.5 py-1 text-[12px] leading-4">
                {level.name}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {sparks === null ? null : (
        <p className="border-t border-[var(--doc-border)] pt-3 text-[13px] text-[var(--doc-muted)]">
          {sparks === 0 ? 'None of your Sparks have this game' : `In the plan of ${plural(sparks, 'Spark')}`}
        </p>
      )}
    </div>
  );
}
