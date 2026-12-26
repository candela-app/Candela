'use client';

import { Award } from 'lucide-react';
import { practiceMilestones, type Milestone, type MilestoneKind } from '@candela/shared';
import { GoalRing } from '@/components/super-admin/Charts';
import { CARD, PatientPageFrame, plural } from './PatientUi';

const GROUPS: Array<{ kind: MilestoneKind; title: string; done: string; word: string }> = [
  { kind: 'sessions', title: 'Finished games', done: 'finished', word: 'game' },
  { kind: 'days', title: 'Practice days', done: 'practised', word: 'day' },
  { kind: 'games', title: 'Different games', done: 'tried', word: 'different game' },
];

function milestoneName({ kind, target }: Milestone): string {
  const group = GROUPS.find((item) => item.kind === kind)!;
  return `${plural(target, group.word)} ${group.done}`;
}

export function MilestoneProgress({ milestone }: { milestone: Milestone }) {
  const { current, target, reached } = milestone;
  const name = milestoneName(milestone);
  return (
    <div className="flex items-center gap-4">
      {reached ? (
        <span
          aria-hidden
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[var(--doc-success-bg)] text-[var(--doc-success-text)]"
        >
          <Award className="size-6" strokeWidth={1.9} />
        </span>
      ) : (
        <GoalRing value={current} target={target} label={name}>
          <span className="text-[12px] font-semibold tabular-nums">{Math.floor((current / target) * 100)}%</span>
        </GoalRing>
      )}
      <div className="min-w-0">
        <p className="text-[14px] font-semibold">{name}</p>
        {reached ? (
          <p className="text-[12px] font-semibold text-[var(--doc-success-text)]">Reached</p>
        ) : (
          <p className="text-[12px] tabular-nums text-[var(--doc-muted)]">
            {current} of {target}
          </p>
        )}
      </div>
    </div>
  );
}

export function Achievements({ totals }: { totals: Record<MilestoneKind, number> }) {
  const milestones = practiceMilestones(totals);
  return (
    <PatientPageFrame
      title="Achievements"
      description={`${milestones.filter((item) => item.reached).length} of ${milestones.length} reached. They count practice, not scores.`}
    >
      {GROUPS.map(({ kind, title }) => (
        <section key={kind} aria-label={title} className={CARD}>
          <h2 className="text-[16px] font-semibold">{title}</h2>
          <ul className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {milestones
              .filter((item) => item.kind === kind)
              .map((item) => (
                <li key={item.target}>
                  <MilestoneProgress milestone={item} />
                </li>
              ))}
          </ul>
        </section>
      ))}
    </PatientPageFrame>
  );
}
