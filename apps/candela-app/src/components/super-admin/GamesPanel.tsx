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
import { AdminDialog } from '@/components/admin/AdminDialog';
import { Badge, DANGER_BTN, FilterTabs } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api, withEmergencyReason } from '@/lib/api';
import { MODULE_CARDS } from '@/lib/shell';
import { useStaffAccess } from '@/lib/use-staff-access';
import { useToast } from '@/lib/toast-context';
import { Loaded } from './Loaded';
import { ReasonDialog } from './ReasonDialog';
import { Facts, Row, ScreenHeading } from './SuperAdminUi';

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
  const canManage = useStaffAccess().can('games', 'manage');
  const [disabled, setDisabled] = useState(new Set(initial));
  const [catalog, setCatalog] = useState<'standard' | 'pediatric'>('standard');
  const [changing, setChanging] = useState<TherapyModuleId | null>(null);
  const [opened, setOpened] = useState<TherapyModuleId | null>(null);
  const families = catalog === 'standard' ? GAME_FAMILIES : PEDIATRIC_GAME_FAMILIES;
  const total = (list: typeof GAME_FAMILIES) => list.reduce((sum, family) => sum + family.moduleIds.length, 0);
  const off = families.flatMap((family) => family.moduleIds).filter((id) => disabled.has(id));
  const turningOn = changing !== null && disabled.has(changing);

  return (
    <>
      <FilterTabs
        label="Choose a game list"
        value={catalog}
        onChange={setCatalog}
        options={[
          { value: 'standard', label: 'Standard', count: total(GAME_FAMILIES) },
          { value: 'pediatric', label: 'Pediatric', count: total(PEDIATRIC_GAME_FAMILIES) },
        ]}
      />
      <p className="text-[14px] font-medium">
        {off.length === 0 ? 'All these games are on.' : `Turned off: ${off.map(gameTitle).join(', ')}`}
      </p>
      <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {families.map((family) => (
          <section key={family.id} aria-labelledby={`family-${family.id}`} className={`${styles.card} overflow-hidden`}>
            <h2 id={`family-${family.id}`} className="px-4 pb-1 pt-3 text-[13px] font-medium text-[var(--doc-muted)] sm:px-5">
              {family.title}
            </h2>
            <ul className="divide-y divide-[var(--doc-border)]">
              {family.moduleIds.map((id) => (
                <li key={id}>
                  <Row title={gameTitle(id)} end={disabled.has(id) ? <Badge tone="warning">Off</Badge> : null} onOpen={() => setOpened(id)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {opened && !changing ? (
        <AdminDialog title={gameTitle(opened)} description={GAME_CATALOG[opened].description} onClose={() => setOpened(null)}>
          <Facts
            items={[
              ['Now', disabled.has(opened) ? 'Off for everyone' : 'On'],
              ['Levels', MODULE_LEVELS[opened].map((level) => level.name).join(', ') || 'One level'],
            ]}
          />
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setOpened(null)} className={styles.secondaryBtn}>
              Close
            </button>
            {canManage ? (
              <button
                type="button"
                onClick={() => setChanging(opened)}
                className={disabled.has(opened) ? styles.primaryBtn : DANGER_BTN}
              >
                {disabled.has(opened) ? 'Turn on' : 'Turn off'}
              </button>
            ) : null}
          </div>
        </AdminDialog>
      ) : null}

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
            setOpened(null);
          }}
        />
      ) : null}
    </>
  );
}

export function GamesPanel() {
  const canManage = useStaffAccess().can('games', 'manage');
  return (
    <>
      <ScreenHeading title="Games" description={`Open a game to see its levels${canManage ? ', or to turn it off if it has a problem' : ''}.`} />
      <Loaded<GameStatus> form path="/api/super-admin/games">{({ disabledModuleIds }) => <GameList initial={disabledModuleIds} />}</Loaded>
    </>
  );
}
