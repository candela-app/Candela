import type { PatientPlanChange } from '@candela/shared';
import { longDate, plural } from './PatientUi';

/** For example "2 games added, 1 game changed on 26 December 2026". */
export function planChangeSummary({ changedAt, changes }: PatientPlanChange): string {
  const parts = (['added', 'changed', 'removed'] as const).flatMap((kind) => {
    const total = changes.filter((change) => change.kind === kind).length;
    return total ? [`${plural(total, 'game')} ${kind}`] : [];
  });
  return `${parts.join(', ')} on ${longDate(changedAt)}`;
}
