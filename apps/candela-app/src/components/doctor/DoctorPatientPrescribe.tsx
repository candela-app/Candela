'use client';

import { MODULE_CARDS } from '@/lib/shell';
import { useAuth } from '@/lib/auth-context';
import { CatalogCue } from '@/components/shared/CatalogCue';
import {
  CATALOG_TO_UI_MODULE,
  DEFAULT_GAMES_PER_DAY,
  GAME_CATALOG,
  GAME_FAMILIES,
  PEDIATRIC_GAME_FAMILIES,
  MAX_GAMES_PER_DAY,
  MODULE_LEVELS,
  canonicalizeDirectionSenseLevels,
  groupByGameFamily,
  type PatientSummary,
  type TherapyModuleId,
} from '@candela/shared';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { useState } from 'react';
import { moduleName } from './DoctorPatientAssignments';

type Props = {
  patient: PatientSummary;
  onToggleModule: (moduleId: TherapyModuleId, enabled: boolean) => void;
  onToggleLevel: (moduleId: TherapyModuleId, levelId: string, enabled: boolean) => void;
  onSetGamesPerDay: (gamesPerDay: number) => void;
};

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand';
const CARD = 'overflow-hidden rounded-[13px] border border-shell-border bg-white';
const ADD_BUTTON = `inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-full border border-brand-border bg-brand-soft px-3.5 text-[13px] font-semibold text-brand hover:border-brand ${FOCUS}`;

function moduleCount(families: { moduleIds: string[] }[]) {
  return families.reduce((sum, family) => sum + family.moduleIds.length, 0);
}

function chosenLevels(patient: PatientSummary, moduleId: TherapyModuleId): string[] {
  const saved = patient.prescribedLevels?.[moduleId] || [];
  return moduleId === 'direction_sense' ? canonicalizeDirectionSenseLevels(saved) : saved;
}

/** The games in the plan come first. Adding is a step of its own below 1024 px, and a second column above it. */
export function DoctorPatientPrescribe({ patient, onToggleModule, onToggleLevel, onSetGamesPerDay }: Props) {
  const turnedOff = new Set(useAuth().session?.disabledModuleIds ?? []);
  const [adding, setAdding] = useState(false);
  const count = patient.prescribedModuleIds.length;

  return (
    <div className="grid items-start gap-[21px] max-sm:gap-4 lg:grid-cols-2">
      <section aria-labelledby="plan-games" className={`min-w-0 space-y-3 ${adding ? 'max-lg:hidden' : ''}`}>
        <div className="flex min-h-[40px] items-center justify-between gap-3">
          <h2 id="plan-games" className="text-[16px] font-semibold text-shell-text">
            {count === 0 ? 'No games in the plan' : `${count} ${count === 1 ? 'game' : 'games'} in the plan`}
          </h2>
          <button type="button" onClick={() => setAdding(true)} className={`${ADD_BUTTON} lg:hidden`}>
            <Plus aria-hidden className="size-4" />
            Add games
          </button>
        </div>
        <div className={CARD}>
          <PlanGames
            patient={patient}
            turnedOff={turnedOff}
            onToggleModule={onToggleModule}
            onToggleLevel={onToggleLevel}
          />
          <label className="flex min-h-[56px] cursor-pointer items-center justify-between gap-3 border-t border-shell-border bg-shell-subtle px-4 py-2">
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold leading-5 text-shell-text">Games a day</span>
              <span className="block text-[12px] leading-4 text-shell-muted">Suggested on the Spark’s home page</span>
            </span>
            <select
              value={patient.gamesPerDay ?? DEFAULT_GAMES_PER_DAY}
              onChange={(event) => onSetGamesPerDay(Number(event.target.value))}
              className={`min-h-[40px] cursor-pointer rounded-[10px] border border-shell-strong bg-white px-3 text-[14px] font-semibold text-shell-text ${FOCUS}`}
            >
              {Array.from({ length: MAX_GAMES_PER_DAY }, (_, index) => index + 1).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section aria-labelledby="add-games" className={`min-w-0 space-y-3 ${adding ? '' : 'max-lg:hidden'}`}>
        <div className="flex min-h-[40px] items-center justify-between gap-3">
          <h2 id="add-games" className="text-[16px] font-semibold text-shell-text">
            Add games
          </h2>
          <button type="button" onClick={() => setAdding(false)} className={`${ADD_BUTTON} lg:hidden`}>
            Done
          </button>
        </div>
        <AddGames patient={patient} turnedOff={turnedOff} onAdd={(moduleId) => onToggleModule(moduleId, true)} />
        <button type="button" onClick={() => setAdding(false)} className={`${ADD_BUTTON} w-full lg:hidden`}>
          Done
        </button>
      </section>
    </div>
  );
}

/** One row for each game in the plan. A tap opens its levels. */
function PlanGames({
  patient,
  turnedOff,
  onToggleModule,
  onToggleLevel,
}: Pick<Props, 'patient' | 'onToggleModule' | 'onToggleLevel'> & { turnedOff: Set<string> }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const games = groupByGameFamily(patient.prescribedModuleIds.map((moduleId) => ({ moduleId }))).flatMap((family) =>
    family.items.map((item) => ({ id: item.moduleId as TherapyModuleId, bar: family.bar })),
  );
  if (games.length === 0) {
    return <p className="px-4 py-6 text-center text-[13px] text-shell-muted">Add a game to start this Spark’s practice.</p>;
  }
  return (
    <ul className="divide-y divide-shell-border">
      {games.map(({ id, bar }) => {
        const open = openId === id;
        const unavailable = turnedOff.has(id);
        const levels = MODULE_LEVELS[id] || [];
        const chosen = chosenLevels(patient, id);
        const on = levels.filter((level) => chosen.includes(level.id)).length;
        const all = on === levels.length;
        return (
          <li key={id}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : id)}
              className={`flex min-h-[58px] w-full cursor-pointer items-center gap-3 px-4 py-2 text-left hover:bg-shell-subtle ${FOCUS} focus-visible:-outline-offset-2`}
            >
              <span aria-hidden className="h-7 w-1 shrink-0 rounded-full" style={{ backgroundColor: bar ?? undefined }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold leading-5 text-shell-text">{moduleName(id)}</span>
                {unavailable ? (
                  <span className="block text-[12px] font-medium leading-4 text-amber-800">Not available now</span>
                ) : levels.length > 0 ? (
                  <span className={`block text-[12px] leading-4 ${on === 0 ? 'font-medium text-amber-800' : 'text-shell-muted'}`}>
                    {on === 0
                      ? 'No levels chosen'
                      : levels.length === 1
                        ? '1 level'
                        : all
                          ? `All ${levels.length} levels`
                          : `${on} of ${levels.length} levels`}
                  </span>
                ) : null}
              </span>
              <ChevronDown
                aria-hidden
                className={`size-[18px] shrink-0 text-shell-muted transition-transform ${open ? 'rotate-180' : ''}`}
              />
            </button>
            {open ? (
              <div className="px-4 pb-3 pl-8">
                {unavailable ? (
                  <p className="pb-2 text-[13px] leading-5 text-amber-800">
                    Kandela has turned this game off for now, so Sparks cannot see it. It comes back for this Spark when the
                    game is on again.
                  </p>
                ) : null}
                {levels.map((level) => (
                  <label
                    key={level.id}
                    className={`flex min-h-[40px] items-center gap-3 text-[13px] font-medium text-shell-text ${
                      unavailable ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={chosen.includes(level.id)}
                      disabled={unavailable}
                      onChange={(event) => onToggleLevel(id, level.id, event.target.checked)}
                      className="size-[18px] shrink-0 rounded border-shell-strong accent-brand"
                    />
                    {level.name}
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() => onToggleModule(id, false)}
                  aria-label={`Remove ${moduleName(id)} from the plan`}
                  className={`mt-1 min-h-[40px] cursor-pointer text-[13px] font-semibold text-red-700 hover:underline ${FOCUS}`}
                >
                  Remove from the plan
                </button>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Every game by family. One in the plan keeps its place here, so nothing moves under the finger. */
function AddGames({
  patient,
  turnedOff,
  onAdd,
}: {
  patient: PatientSummary;
  turnedOff: Set<string>;
  onAdd: (moduleId: TherapyModuleId) => void;
}) {
  const [catalog, setCatalog] = useState<'normal' | 'pediatric'>('normal');
  const families = catalog === 'normal' ? GAME_FAMILIES : PEDIATRIC_GAME_FAMILIES;
  return (
    <>
      <div role="group" aria-label="Kind of games" className="flex rounded-[13px] bg-gray-200 p-1">
        {(
          [
            ['normal', 'Standard games', GAME_FAMILIES],
            ['pediatric', 'Pediatric games', PEDIATRIC_GAME_FAMILIES],
          ] as const
        ).map(([value, label, list]) => (
          <button
            key={value}
            type="button"
            aria-pressed={catalog === value}
            onClick={() => setCatalog(value)}
            className={`flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-semibold ${FOCUS} ${
              catalog === value ? 'bg-white text-brand shadow-sm' : 'text-gray-600'
            }`}
          >
            <CatalogCue label={label} count={moduleCount(list)} />
          </button>
        ))}
      </div>
      {families.length === 0 ? <p className="text-[13px] text-shell-muted">No pediatric games yet.</p> : null}
      {families.map((family) => (
        <div key={family.id} className={CARD}>
          <h3 className="flex items-center gap-2 border-b border-shell-border bg-shell-subtle px-4 py-2 text-[12px] font-semibold leading-4 text-shell-muted">
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: family.bar }} />
            {family.title}
          </h3>
          <ul className="divide-y divide-shell-border">
            {family.moduleIds.map((moduleId) => {
              const card = MODULE_CARDS.find((item) => item.uiId === CATALOG_TO_UI_MODULE[moduleId]);
              return (
                <li key={moduleId} className="flex min-h-[58px] items-center gap-3 px-4 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold leading-5 text-shell-text">{moduleName(moduleId)}</span>
                    <span className="block text-pretty text-[12px] leading-4 text-shell-muted">
                      {card?.body || GAME_CATALOG[moduleId].description}
                    </span>
                  </span>
                  {patient.prescribedModuleIds.includes(moduleId) ? (
                    <span className="inline-flex min-h-[40px] shrink-0 items-center gap-1 text-[13px] font-semibold text-emerald-700">
                      <Check aria-hidden className="size-4" />
                      In plan
                    </span>
                  ) : turnedOff.has(moduleId) ? (
                    <span className="shrink-0 text-[12px] font-medium text-amber-800">Not available</span>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Add ${moduleName(moduleId)}`}
                      onClick={() => onAdd(moduleId)}
                      className={ADD_BUTTON}
                    >
                      Add
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}
