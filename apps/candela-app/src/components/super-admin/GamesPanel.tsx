'use client';

import {
  CATALOG_TO_UI_MODULE,
  GAME_CATALOG,
  GAME_FAMILIES,
  MODULE_LEVELS,
  PEDIATRIC_GAME_FAMILIES,
  type TherapyModuleId,
} from '@candela/shared';
import { useState } from 'react';
import { Badge, FilterTabs, PageHeading } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api, withEmergencyReason } from '@/lib/api';
import { MODULE_CARDS } from '@/lib/shell';
import { useToast } from '@/lib/toast-context';
import { Loaded } from './Loaded';
import { ReasonDialog } from './ReasonDialog';

interface GameStatus {
  disabledModuleIds: string[];
}

/** The names patients and doctors see. */
export function gameTitle(id: string): string {
  const card = MODULE_CARDS.find((item) => item.uiId === CATALOG_TO_UI_MODULE[id]);
  return card?.title ?? GAME_CATALOG[id as TherapyModuleId]?.name ?? id;
}

function GameList({ initial }: { initial: string[] }) {
  const toast = useToast();
  const [disabled, setDisabled] = useState(new Set(initial));
  const [catalog, setCatalog] = useState<'standard' | 'pediatric'>('standard');
  const [changing, setChanging] = useState<TherapyModuleId | null>(null);
  const families = catalog === 'standard' ? GAME_FAMILIES : PEDIATRIC_GAME_FAMILIES;
  const total = (list: typeof GAME_FAMILIES) => list.reduce((sum, family) => sum + family.moduleIds.length, 0);
  const turningOn = changing !== null && disabled.has(changing);

  return (
    <>
      <FilterTabs
        label="Choose a game list"
        value={catalog}
        onChange={setCatalog}
        options={[
          { value: 'standard', label: 'Standard games', count: total(GAME_FAMILIES) },
          { value: 'pediatric', label: 'Pediatric games', count: total(PEDIATRIC_GAME_FAMILIES) },
        ]}
      />
      {families.map((family) => (
        <section key={family.id} className={`${styles.card} overflow-hidden`}>
          <div className="border-b border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] px-5 py-3.5">
            <h2 className="text-[14px] font-semibold">{family.title}</h2>
            <p className="text-[12px] text-[var(--doc-muted)]">{family.body}</p>
          </div>
          <ul className="divide-y divide-[var(--doc-border)]">
            {family.moduleIds.map((id) => {
              const off = disabled.has(id);
              const levels = MODULE_LEVELS[id];
              return (
                <li key={id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 sm:flex-nowrap">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold">{gameTitle(id)}</span>
                      <Badge tone={off ? 'warning' : 'success'}>{off ? 'Off' : 'On'}</Badge>
                    </p>
                    <p className="mt-0.5 text-[13px] leading-[21px] text-[var(--doc-muted)]">{GAME_CATALOG[id].description}</p>
                    <p className="mt-1 text-[12px] leading-[18px] text-[var(--doc-muted)]">
                      {levels.length > 0 ? `Levels: ${levels.map((level) => level.name).join(', ')}` : 'One level'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChanging(id)}
                    aria-label={`Turn ${off ? 'on' : 'off'} ${gameTitle(id)}`}
                    className={`${styles.secondaryBtn} shrink-0`}
                  >
                    {off ? 'Turn on' : 'Turn off'}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {changing ? (
        <ReasonDialog
          title={`Turn ${turningOn ? 'on' : 'off'} ${gameTitle(changing)}?`}
          description={
            turningOn
              ? 'Sparks will see it again, including everyone who had it prescribed before.'
              : 'It disappears for all Sparks the next time they open Kandela, and doctors cannot prescribe it. Prescriptions and saved results are kept.'
          }
          action={turningOn ? 'Turn on' : 'Turn off'}
          onClose={() => setChanging(null)}
          onSubmit={async (reason) => {
            const { disabledModuleIds } = await api<GameStatus>(
              `/api/super-admin/games/${changing}/turn-${turningOn ? 'on' : 'off'}`,
              withEmergencyReason(reason, { method: 'POST' }),
            );
            setDisabled(new Set(disabledModuleIds));
            toast.success(`${gameTitle(changing)} is ${turningOn ? 'on' : 'off'}`);
            setChanging(null);
          }}
        />
      ) : null}
    </>
  );
}

export function GamesPanel() {
  return (
    <>
      <PageHeading title="Games" description="Every game in Kandela, with its levels. Turn one off if it has a problem." />
      <Loaded<GameStatus> form path="/api/super-admin/games">{({ disabledModuleIds }) => <GameList initial={disabledModuleIds} />}</Loaded>
    </>
  );
}
