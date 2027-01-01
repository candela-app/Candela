'use client';

import type { PracticeWeek } from '@candela/shared';
import { formatDate } from '@/components/admin/admin-types';
import { ColumnChart, NAVY } from './Charts';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SESSIONS = [{ label: 'Sessions', color: NAVY }];

export function WeekdayChart({ weekdays }: { weekdays: number[] }) {
  return (
    <ColumnChart
      series={SESSIONS}
      columns={WEEKDAYS.map((label, index) => ({ id: label, label, short: label.slice(0, 3), values: [weekdays[index]] }))}
      empty="Nobody practised in the last 30 days."
    />
  );
}

/** Names a week by its Monday. */
export const weekLabels = (weekStart: string) => ({
  id: weekStart,
  label: `Week of ${formatDate(`${weekStart}T00:00:00`)}`,
  short: new Date(`${weekStart}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
});

export function WeeksChart({ weeks, count, empty }: { weeks: PracticeWeek[]; count: 'practised' | 'joined'; empty: string }) {
  return (
    <ColumnChart
      series={[{ label: 'Sparks', color: NAVY }]}
      columns={weeks.map((week) => ({ ...weekLabels(week.weekStart), values: [week[count]] }))}
      empty={empty}
    />
  );
}
