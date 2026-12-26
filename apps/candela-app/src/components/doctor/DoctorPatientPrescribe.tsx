'use client';

import { MODULE_CARDS } from '@/lib/shell';
import { useAuth } from '@/lib/auth-context';
import { ChevronUpIcon } from '@/components/icons/VectorIcons';
import {
  CATALOG_TO_UI_MODULE,
  DEFAULT_GAMES_PER_DAY,
  GAME_CATALOG,
  GAME_FAMILIES,
  PEDIATRIC_GAME_FAMILIES,
  MAX_GAMES_PER_DAY,
  MODULE_LEVELS,
  canonicalizeDirectionSenseLevels,
  type PatientSummary,
  type TherapyModuleId,
} from '@candela/shared';
import { useState } from 'react';

type Props = {
  patient: PatientSummary;
  onToggleModule: (moduleId: TherapyModuleId, enabled: boolean) => void;
  onToggleLevel: (moduleId: TherapyModuleId, levelId: string, enabled: boolean) => void;
  onSetGamesPerDay: (gamesPerDay: number) => void;
};

function moduleCount(families: { moduleIds: string[] }[]) {
  return families.reduce((sum, family) => sum + family.moduleIds.length, 0);
}

export function DoctorPatientPrescribe({ patient, onToggleModule, onToggleLevel, onSetGamesPerDay }: Props) {
  const turnedOff = new Set(useAuth().session?.disabledModuleIds ?? []);
  const [catalog, setCatalog] = useState<'normal' | 'pediatric'>('normal');
  const [openFamilyId, setOpenFamilyId] = useState<string | null>(null);
  const [openModuleId, setOpenModuleId] = useState<TherapyModuleId | null>(null);
  const families = catalog === 'normal' ? GAME_FAMILIES : PEDIATRIC_GAME_FAMILIES;

  function selectCatalog(next: 'normal' | 'pediatric') {
    setCatalog(next);
    setOpenFamilyId(null);
    setOpenModuleId(null);
  }

  return (
    <div>
      <label className="mb-[21px] flex flex-wrap items-center justify-between gap-[13px] rounded-[13px] border border-shell-border bg-shell-subtle px-[13px] py-[13px]">
        <span className="min-w-0">
          <span className="block text-[13px] font-semibold text-shell-text">Games a day</span>
          <span className="block text-pretty text-[13px] leading-[21px] text-shell-muted">
            How many games the patient’s home page suggests each day. They can still play any game in the plan.
          </span>
        </span>
        <select
          value={patient.gamesPerDay ?? DEFAULT_GAMES_PER_DAY}
          onChange={(event) => onSetGamesPerDay(Number(event.target.value))}
          className="rounded-[10px] border border-shell-strong bg-white px-[13px] py-[8px] text-[13px] font-semibold text-shell-text"
        >
          {Array.from({ length: MAX_GAMES_PER_DAY }, (_, index) => index + 1).map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <p className="mb-[13px] text-[13px] font-semibold text-shell-muted">Prescribed modules</p>
      <p className="mb-[13px] text-[13px] leading-[21px] text-shell-muted">
        Assign activities here. Open Analytics for session performance.
      </p>
      <div className="mx-auto mb-[21px] flex w-full max-w-[576px] rounded-[13px] bg-gray-200 p-[8px]">
        <button
          type="button"
          onClick={() => selectCatalog('normal')}
          className={`flex flex-1 cursor-pointer items-center justify-center gap-[8px] rounded-[8px] py-[13px] text-[13px] font-semibold ${
            catalog === 'normal' ? 'bg-white text-brand shadow-sm' : 'text-gray-500'
          }`}
        >
          Standard games
          <span
            className={`rounded-full px-[8px] py-[8px] text-[13px] ${
              catalog === 'normal' ? 'bg-brand-soft text-brand' : 'bg-gray-100 text-gray-500'
            }`}
          >
            {moduleCount(GAME_FAMILIES)}
          </span>
        </button>
        <button
          type="button"
          onClick={() => selectCatalog('pediatric')}
          className={`flex flex-1 cursor-pointer items-center justify-center gap-[8px] rounded-[8px] py-[13px] text-[13px] font-semibold ${
            catalog === 'pediatric' ? 'bg-white text-brand shadow-sm' : 'text-gray-500'
          }`}
        >
          Pediatric games
          <span
            className={`rounded-full px-[8px] py-[8px] text-[13px] ${
              catalog === 'pediatric' ? 'bg-brand-soft text-brand' : 'bg-gray-100 text-gray-500'
            }`}
          >
            {moduleCount(PEDIATRIC_GAME_FAMILIES)}
          </span>
        </button>
      </div>
      {families.length === 0 ? (
        <p className="text-[13px] text-shell-muted">No pediatric games yet.</p>
      ) : (
        <div className="space-y-[13px]">
          {families.map((family) => {
            const familyOpen = openFamilyId === family.id;
            const prescribedInFamily = family.moduleIds.filter((id) =>
              patient.prescribedModuleIds.includes(id),
            ).length;

            return (
              <div key={family.id} className="overflow-hidden rounded-[13px] border border-shell-border">
                <button
                  type="button"
                  onClick={() => {
                    setOpenFamilyId((current) => (current === family.id ? null : family.id));
                    setOpenModuleId(null);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-[13px] px-[13px] py-[13px] text-left hover:bg-shell-subtle"
                >
                  <span>
                    <span className="block text-[13px] font-semibold text-shell-text">{family.title}</span>
                    <span className="mt-[8px] block text-[13px] text-shell-muted">{family.body}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-[8px]">
                    <span
                      className="rounded-full px-[8px] py-[8px] text-[13px] font-semibold"
                      style={{ color: family.accent, backgroundColor: `${family.accent}14` }}
                    >
                      {prescribedInFamily}/{family.moduleIds.length}
                    </span>
                    <ChevronUpIcon
                      className={`h-4 w-4 text-gray-400 transition-transform ${familyOpen ? '' : 'rotate-180'}`}
                    />
                  </span>
                </button>

                {familyOpen ? (
                  <div className="space-y-[13px] border-t border-shell-border bg-gray-50/60 px-[13px] pb-[13px] pt-[13px]">
                    <div className="grid grid-cols-1 items-start gap-[13px] sm:grid-cols-2">
                      {family.moduleIds.map((moduleId) => {
                        const mod = GAME_CATALOG[moduleId];
                        const card = MODULE_CARDS.find(
                          (item) => item.uiId === CATALOG_TO_UI_MODULE[moduleId],
                        );
                        const on = patient.prescribedModuleIds.includes(mod.id);
                        const unavailable = turnedOff.has(mod.id);
                        const moduleOpen = openModuleId === mod.id;
                        const levels = MODULE_LEVELS[mod.id] || [];
                        const selectedLevels =
                          mod.id === 'direction_sense'
                            ? canonicalizeDirectionSenseLevels(
                                patient.prescribedLevels?.[mod.id] || [],
                              )
                            : patient.prescribedLevels?.[mod.id] || [];

                        return (
                          <div
                            key={mod.id}
                            className={`relative overflow-hidden rounded-[13px] border bg-white ${
                              moduleOpen
                                ? 'border-brand ring-2 ring-brand-border'
                                : 'border-shell-border'
                            }`}
                          >
                            <div
                              className="absolute left-0 right-0 top-0 h-1.5"
                              style={{ backgroundColor: card?.bar || family.bar }}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setOpenModuleId((current) => (current === mod.id ? null : mod.id))
                              }
                              className="w-full cursor-pointer p-[13px] text-left hover:bg-shell-subtle"
                            >
                              <div className="flex items-start justify-between gap-[8px] pt-[8px]">
                                <div>
                                  <span className="block text-[13px] font-semibold text-shell-text">
                                    {card?.title || mod.name}
                                  </span>
                                  <span className="mt-[8px] block text-[13px] leading-relaxed text-shell-muted">
                                    {card?.body || mod.description}
                                  </span>
                                </div>
                                <span className="flex shrink-0 items-center gap-[8px]">
                                  {unavailable ? (
                                    <span className="rounded-full bg-amber-50 px-[8px] py-[8px] text-[13px] font-semibold text-amber-700">
                                      Not available
                                    </span>
                                  ) : on ? (
                                    <span className="rounded-full bg-emerald-50 px-[8px] py-[8px] text-[13px] font-semibold text-emerald-700">
                                      On
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-shell-hover px-[8px] py-[8px] text-[13px] font-semibold text-shell-muted">
                                      Off
                                    </span>
                                  )}
                                  <ChevronUpIcon
                                    className={`h-4 w-4 text-gray-400 transition-transform ${moduleOpen ? '' : 'rotate-180'}`}
                                  />
                                </span>
                              </div>
                            </button>

                            {moduleOpen ? (
                              <div className="border-t border-shell-border px-[13px] pb-[13px]">
                                {unavailable ? (
                                  <p className="pt-[13px] text-[13px] leading-[21px] text-amber-700">
                                    Kandela has turned this game off for now, so patients cannot see it.
                                    {on ? ' It comes back for this patient when the game is on again.' : ''}
                                  </p>
                                ) : null}
                                <div className="flex items-center justify-end pt-[13px]">
                                  <label className="flex cursor-pointer items-center gap-[8px]">
                                    <input
                                      type="checkbox"
                                      checked={on}
                                      disabled={unavailable && !on}
                                      onChange={(e) => onToggleModule(mod.id, e.target.checked)}
                                      className="h-4 w-4 rounded border-shell-strong text-brand focus:ring-brand/25"
                                    />
                                    <span className="text-[13px] font-semibold text-shell-muted">Prescribe</span>
                                  </label>
                                </div>
                                {levels.length > 0 ? (
                                  <div className="mt-[13px] grid grid-cols-1 gap-[8px]">
                                    {levels.map((level) => {
                                      const levelOn = selectedLevels.includes(level.id);
                                      return (
                                        <label
                                          key={level.id}
                                          className={`flex items-center gap-[8px] rounded-[8px] border px-[13px] py-[13px] ${
                                            on && !unavailable
                                              ? 'cursor-pointer border-shell-border bg-shell-subtle'
                                              : 'cursor-not-allowed border-shell-border bg-shell-subtle opacity-50'
                                          }`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={on && levelOn}
                                            disabled={!on || unavailable}
                                            onChange={(e) =>
                                              onToggleLevel(mod.id, level.id, e.target.checked)
                                            }
                                            className="h-3.5 w-3.5 rounded border-shell-strong text-brand focus:ring-brand/25"
                                          />
                                          <span className="text-[13px] font-medium text-shell-muted">
                                            {level.name}
                                          </span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <p className="mt-[13px] text-[13px] text-shell-muted">
                                    Turn prescribe on to assign this module. There are no extra levels.
                                  </p>
                                )}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
