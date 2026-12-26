'use client';

import {
  CATALOG_TO_UI_MODULE,
  GAME_CATALOG,
  GAME_FAMILIES,
  MODULE_LEVELS,
  PEDIATRIC_GAME_FAMILIES,
} from '@candela/shared';
import { Badge, PageHeading } from '@/components/admin/AdminUi';
import { plural } from '@/components/patient/PatientUi';
import { useAuth } from '@/lib/auth-context';
import { MODULE_CARDS } from '@/lib/shell';
import { Caseload } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { moduleName } from './DoctorPatientAssignments';

export function GamesGuide() {
  const turnedOff = useAuth().session?.disabledModuleIds ?? [];
  const pediatric = new Set(PEDIATRIC_GAME_FAMILIES.flatMap((family) => family.moduleIds));
  return (
    <>
      <PageHeading title="Games guide" description="What each game practises, its levels, and how many of your patients have it." />
      <Caseload>
        {({ patients }) => (
          <div className="space-y-6">
            {GAME_FAMILIES.map((family) => (
              <section key={family.id} aria-labelledby={`family-${family.id}`}>
                <h2 id={`family-${family.id}`} className="text-[16px] font-semibold">
                  {family.title}
                </h2>
                <p className="text-[13px] text-[var(--doc-muted)]">{family.body}</p>
                <ul className="mt-3 grid gap-4 md:grid-cols-2">
                  {family.moduleIds.map((id) => {
                    const card = MODULE_CARDS.find((item) => item.uiId === CATALOG_TO_UI_MODULE[id]);
                    const levels = MODULE_LEVELS[id].map((level) => level.name);
                    const count = patients.filter((patient) => patient.prescribedGameIds.includes(id)).length;
                    return (
                      <li key={id} className={`${styles.card} flex flex-col p-5`}>
                        <div className="flex flex-wrap items-center gap-2">
                          <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: card?.accent ?? family.accent }} />
                          <h3 className="text-[15px] font-semibold">{moduleName(id)}</h3>
                          {pediatric.has(id) ? <Badge tone="primary">Also for children</Badge> : null}
                          {turnedOff.includes(id) ? <Badge tone="warning">Turned off for now</Badge> : null}
                        </div>
                        <p className="mt-2 text-pretty text-[13px] leading-[20px]">{GAME_CATALOG[id].description}</p>
                        {levels.length > 0 ? (
                          <p className="mt-2 text-pretty text-[13px] leading-[20px] text-[var(--doc-muted)]">
                            {plural(levels.length, 'level')}: {levels.join(', ')}
                          </p>
                        ) : null}
                        <p className="mt-auto pt-3 text-[12px] font-medium text-[var(--doc-muted)]">
                          {count === 0 ? 'None of your patients have it' : `In the plan of ${plural(count, 'patient')}`}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Caseload>
    </>
  );
}
