'use client';

import { RETENTION_WEEKS, type PlatformActivity } from '@candela/shared';
import { TABLE_HEAD } from '@/components/admin/AdminUi';
import { AnswerCard } from '@/components/common/AnswerCard';
import { NEUTRAL, RingChart, STEPS } from './Charts';
import { weekLabels } from './InsightCards';
import { Loaded } from './Loaded';
import { PATIENTS_DETAIL, PracticeChart, PracticeTable, count } from './PracticeChart';
import { ScreenHeading } from './SuperAdminUi';

export const activityPath = () =>
  `/api/super-admin/activity?timeZone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

function LastPracticeCard({ groups }: { groups: PlatformActivity['groups'] }) {
  const total = groups.last7Days + groups.last30Days + groups.longer + groups.never;
  return (
    <AnswerCard
      topic="When Sparks last practised"
      answer={total === 0 ? 'No Sparks yet' : `${groups.last7Days} of ${count(total, 'Spark')} practised this week`}
    >
      <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">Only Sparks who have opened their account</p>
      <RingChart
        unit="Sparks"
        parts={[
          { label: 'In the last 7 days', value: groups.last7Days, color: STEPS[0] },
          { label: '7 to 30 days ago', value: groups.last30Days, color: STEPS[1] },
          { label: 'Over 30 days ago', value: groups.longer, color: STEPS[2] },
          { label: 'Never', value: groups.never, color: NEUTRAL },
        ]}
      />
    </AnswerCard>
  );
}

function SessionsCard({ data: { days, groups, sessionsLast7Days } }: { data: PlatformActivity }) {
  return (
    <AnswerCard topic="Practice sessions" answer={`${count(sessionsLast7Days, 'session')} in the last 7 days`}>
      <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">
        {groups.last7Days > 0 ? `About ${(sessionsLast7Days / groups.last7Days).toFixed(1)} for each Spark who practised. ` : ''}
        The graph shows 30 days.
      </p>
      <PracticeChart days={days} detail={PATIENTS_DETAIL} />
      <PracticeTable days={days} detail={PATIENTS_DETAIL} />
    </AnswerCard>
  );
}

/** Whether new Sparks come back. Groups that are too new to say anything are left out. */
function RetentionCard({ retention }: { retention: PlatformActivity['retention'] }) {
  const rows = retention.filter(({ returned }) => returned.some((value) => value !== null));
  const second = rows.filter(({ returned }) => returned[0] !== null);
  const joined = second.reduce((sum, row) => sum + row.patients, 0);
  const back = second.reduce((sum, row) => sum + (row.returned[0] ?? 0), 0);
  return (
    <AnswerCard
      topic="Do new Sparks keep practising?"
      answer={joined === 0 ? 'Too early to say' : `${back} of ${joined} practised in their second week`}
      className="lg:col-span-2"
    >
      <p className="mt-0.5 text-pretty text-[13px] text-[var(--doc-muted)]">
        {rows.length === 0
          ? 'This shows once a group of new Sparks is two weeks old.'
          : 'By the week their trial started. Darker means more came back. A dash means that week is not over yet.'}
      </p>
      {rows.length > 0 ? (
        <table className="mt-3 w-full text-[13px] tabular-nums">
          <thead className={TABLE_HEAD}>
            <tr>
              <th scope="col" className="px-2 py-2.5 text-left font-semibold sm:px-4">Started</th>
              <th scope="col" className="px-2 py-2.5 text-right font-semibold sm:px-4">Sparks</th>
              {RETENTION_WEEKS.map((week) => (
                <th key={week} scope="col" className="px-2 py-2.5 text-right font-semibold sm:px-4">
                  Week {week}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--doc-border)]">
            {rows.map((row) => (
              <tr key={row.weekStart}>
                <th scope="row" className="whitespace-nowrap px-2 py-2.5 text-left font-normal sm:px-4">
                  {weekLabels(row.weekStart).short}
                </th>
                <td className="px-2 py-2.5 text-right sm:px-4">{row.patients}</td>
                {row.returned.map((returned, index) => (
                  <td
                    key={RETENTION_WEEKS[index]}
                    className="px-2 py-2.5 text-right sm:px-4"
                    style={returned === null ? undefined : { background: `rgba(95, 123, 166, ${(returned / row.patients) * 0.45})` }}
                  >
                    {returned === null ? (
                      <>
                        <span aria-hidden className="text-[var(--doc-muted)]">–</span>
                        <span className="sr-only">Not over yet</span>
                      </>
                    ) : (
                      percent(returned, row.patients)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </AnswerCard>
  );
}

export function ActivityPanel() {
  return (
    <>
      <ScreenHeading title="Platform activity" description="How often Sparks practise, across all of Kandela. No results or scores." />
      <Loaded<PlatformActivity> path={activityPath()}>
        {(data) => (
          <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
            <LastPracticeCard groups={data.groups} />
            <SessionsCard data={data} />
            <RetentionCard retention={data.retention} />
          </div>
        )}
      </Loaded>
    </>
  );
}
